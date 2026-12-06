import superagent from 'superagent';
import {existsSync, readFileSync, renameSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';

import {Message, MessageTarget, MessageTemplate, Nation, QueuedNation, SendResult} from '../interfaces/types';
import {MESSAGE_COOLDOWN_MS, SUBJECT_LIMIT} from '../config/defaults';
import {customizeMessage} from '../utilities/templating';
import {compactHtml} from '../utilities/html';
import {hasPlaceholders, lockSummary} from '../utilities/locks';
import {chooseTemplateIndex, readinessText, templatesReady} from '../utilities/templates';
import analytics from './analytics';
import database from './database';
import state from './state';
import events from './events';
import dLog from '../utilities/debugLog';

const SEND_URL = 'https://politicsandwar.com/api/send-message/';
const SEND_DELAY_MS = 1500;
const MAX_QUEUE = 200;
const MAX_ATTEMPTS = 3;
const RETRY_DELAY_MS = 5 * 60 * 1000;
const MAX_SENT_MESSAGES = 250;

interface QueueEntry extends QueuedNation {
  attempts: number;
  nextAttemptAt: number;
}

/**
 * The outbound side of the relay: composes, rate-limits, sends, and records.
 */
class Messages {
  public sentMessages: Message[] = [];

  private queue: QueueEntry[] = [];
  private flushing = false;
  private queueFile = '';
  /** Nation ids currently mid-send, to stop a manual test racing the queue. */
  private inFlight = new Set<number>();

  /**
   * Restores the queue from disk. Called once after the working directory and
   * config are known, before the scheduler starts.
   */
  initQueue(workingDir: string): void {
    this.queueFile = join(workingDir, 'queue.json');

    if (!existsSync(this.queueFile)) return;

    try {
      const raw = JSON.parse(readFileSync(this.queueFile, 'utf8')) as QueueEntry[];
      if (!Array.isArray(raw)) return;

      this.queue = raw.filter((entry) =>
        entry &&
        entry.nation &&
        Number.isInteger(entry.nation.nation_id) &&
        Number.isInteger(entry.timeQueued));

      console.log(`[queue] restored ${this.queue.length} nation(s)`);
    } catch (error) {
      console.error('[queue] could not restore queue.json:', error);
    }
  }

  private persistQueue(): void {
    if (!this.queueFile) return;

    try {
      const temporary = `${this.queueFile}.tmp`;
      writeFileSync(temporary, JSON.stringify(this.queue));
      renameSync(temporary, this.queueFile);
    } catch (error) {
      console.error('[queue] could not persist queue.json:', error);
    }
  }

  /** How many nations are waiting for their queue window. */
  get queueSize(): number {
    return this.queue.length;
  }

  /** Read-only view for the dashboard. */
  queueSnapshot() {
    const now = Date.now();
    return this.queue.map((entry) => ({
      nation_id: entry.nation.nation_id,
      nation: entry.nation.nation,
      leader: entry.nation.leader,
      score: entry.nation.score,
      queuedAt: entry.timeQueued,
      dueAt: entry.timeQueued + state.config.queueTime,
      attempts: entry.attempts,
      ready: entry.nextAttemptAt <= now,
      templateId: entry.templateId,
      templateName: this.templateName(entry.templateId),
    }));
  }

  private templateName(templateId?: string): string | undefined {
    if (!templateId) return undefined;
    return state.config.templates.find((template) => template.id === templateId)?.name;
  }

  private selectTemplateId(): string | undefined {
    const config = state.config;
    if (!config.multiTemplateEnabled || config.templates.length === 0) return undefined;

    const index = config.templateMode === 'weighted' ?
      chooseTemplateIndex(config.templates, 'weighted', 0) :
      chooseTemplateIndex(config.templates, 'even', state.nextTemplateCursor());

    return config.templates[index]?.id;
  }

  /**
   * Adds a nation to the send queue. Already-queued nations are ignored.
   * @return true when the nation was newly queued.
   */
  enqueue(nation: Nation): boolean {
    if (this.queue.some((entry) => entry.nation.nation_id === nation.nation_id)) return false;
    if (this.queue.length >= MAX_QUEUE) {
      dLog(`Queue is full (${MAX_QUEUE}); dropping ${nation.nation}.`);
      return false;
    }

    this.queue.push({
      nation,
      timeQueued: Date.now(),
      attempts: 0,
      nextAttemptAt: Date.now() + state.config.queueTime,
      templateId: this.selectTemplateId(),
    });

    const entry = this.queue[this.queue.length - 1];
    this.persistQueue();
    console.log(
        `Queued ${nation.nation} (#${nation.nation_id})` +
        `${entry.templateId ? ` for ${this.templateName(entry.templateId) ?? entry.templateId}` : ''}.`,
    );
    return true;
  }

  /** Empties the queue (used by the dashboard's "clear queue" action). */
  clearQueue(): number {
    const count = this.queue.length;
    this.queue = [];
    this.persistQueue();
    return count;
  }

  /**
   * Sends every queued nation whose window has elapsed.
   * Retries transient failures up to MAX_ATTEMPTS; drops permanent ones.
   */
  async flushQueue(): Promise<void> {
    if (this.flushing) return;
    if (state.config.multiTemplateEnabled && !templatesReady(state.config.templates)) return;
    this.flushing = true;

    try {
      const now = Date.now();
      const due = this.queue.filter((entry) => entry.nextAttemptAt <= now);

      for (const entry of due) {
        const result = await this.sendMessage(entry.nation, {templateId: entry.templateId});
        const permanent = isPermanentFailure(result.error);

        if (result.ok || permanent) {
          this.queue = this.queue.filter((candidate) => candidate !== entry);
          continue;
        }

        entry.attempts += 1;
        entry.nextAttemptAt = Date.now() + RETRY_DELAY_MS;

        if (entry.attempts >= MAX_ATTEMPTS) {
          this.queue = this.queue.filter((candidate) => candidate !== entry);
          console.error(`Dropping ${entry.nation.nation} after ${entry.attempts} failed attempts.`);
        }

        // Respect the API's one-message-per-moment pace even while retrying.
        await delay(SEND_DELAY_MS);
      }
    } finally {
      this.flushing = false;
      this.persistQueue();
    }
  }

  /**
   * Sends one recruitment message.
   *
   * The 60-hour cooldown is reserved *before* the network call and released
   * only when P&W definitively rejects the message. A timeout, a 5xx, or an
   * unreadable response keeps the reservation: skipping one nation is
   * preferable to ever messaging them twice.
   *
   * @param target nation to message
   * @param options.test allows allied nations (normally blocked). The cooldown
   *   still applies, and a successful test starts it too.
   * @param options.templateId which multi-template slot to use; ignored when
   *   multi-template mode is off.
   */
  async sendMessage(
      target: MessageTarget,
      options: {test?: boolean; templateId?: string} = {},
  ): Promise<SendResult> {
    const test = options.test === true;
    const config = state.config;
    const message: Message = {
      nation: target,
      sentTimeMilliseconds: 0,
      successful: false,
      test,
    };

    if (!Number.isInteger(target.nation_id) || target.nation_id <= 0) {
      return fail(message, 'Nation id must be a positive integer.');
    }

    if (!config.apiKey) {
      return fail(message, 'No Politics & War API key is configured.');
    }

    if (!test && 'alliance_id' in target && Number(target.alliance_id) > 0) {
      return fail(message, 'Nation is in an alliance; automated recruitment is not allowed.');
    }

    let template: MessageTemplate | undefined;

    if (config.multiTemplateEnabled) {
      if (!templatesReady(config.templates)) {
        return fail(
            message,
            `Multi-template sending is blocked: ${readinessText(config.templates)}`,
        );
      }

      template = options.templateId ?
        config.templates.find((candidate) => candidate.id === options.templateId) :
        config.templates[0];

      if (!template) {
        return fail(message, `Template ${options.templateId} was not found.`);
      }

      message.templateId = template.id;
      message.templateName = template.name;
    } else {
      const locks = lockSummary(config.messageHTML, config.messageSubject);

      if (locks.count > 0) {
        return fail(
            message,
            `Message template is locked (${locks.count} lock${locks.count === 1 ? '' : 's'}); ` +
            'remove the <lock> blocks before sending.',
        );
      }

      if (hasPlaceholders(config.messageHTML)) {
        return fail(message, 'Message still contains REPLACE_WITH_INVITE; replace it before sending.');
      }
    }

    const sourceSubject = template?.subject ?? config.messageSubject;
    const sourceHtml = template?.html ?? config.messageHTML;

    const nationId = target.nation_id;

    if (this.inFlight.has(nationId)) {
      return fail(message, 'A message to this nation is already in flight.');
    }
    this.inFlight.add(nationId);

    try {
      const recent = await database
          .wasNationMessagedRecently(nationId, MESSAGE_COOLDOWN_MS)
          .catch(() => false);

      if (recent) {
        return fail(message, 'Nation was already messaged inside the 60-hour cooldown.');
      }

      const rawSubject = customizeMessage(sourceSubject, target, {
        allianceName: config.allianceName,
        allianceId: config.allianceId,
      });
      const subject = clampSubject(rawSubject);

      if (!subject) {
        return fail(message, 'Subject is empty after token expansion.');
      }
      if (subject !== rawSubject) {
        dLog(`Subject trimmed to P&W's ${SUBJECT_LIMIT}-character limit: ${subject}`);
      }

      let html = customizeMessage(sourceHtml, target, {
        allianceName: config.allianceName,
        allianceId: config.allianceId,
      });

      html = await analytics.instrumentMessage(html, template?.id).catch((error) => {
        dLog(`Tracking could not be applied: ${String(error)}`);
        return html;
      });

      // P&W turns every source newline into a <br>; collapse indentation so the
      // message renders as authored instead of double-spaced.
      html = compactHtml(html);

      // Reserve the cooldown before the message leaves. If this cannot be
      // persisted we refuse to send rather than risk an untracked message.
      try {
        await database.recordMessagedNation(nationId);
      } catch (error) {
        console.error(`Could not reserve the cooldown for #${nationId}:`, error);
        return fail(message, 'Could not record the 60-hour cooldown; refusing to send.');
      }

      dLog(`Sending to ${target.nation} (#${nationId})`);

      try {
        const response = await superagent
            .post(SEND_URL)
            .type('form')
            .accept('json')
            .send({
              key: config.apiKey,
              to: nationId,
              subject,
              message: html,
            });

        const body = parseMessageResponse(response.body, response.text);

        if (!isSuccessful(body)) {
          const reason = rejectionReason(body) ?? 'Politics & War rejected the message.';

          if (isDefinitiveRejection(body)) {
            await database.clearMessagedNation(nationId).catch((error) => {
              console.error(`Could not clear the reserved cooldown for #${nationId}:`, error);
            });
          } else {
            dLog(`Keeping the cooldown for #${nationId}: response was not a definitive rejection.`);
          }

          dLog(`P&W rejected #${nationId}: ${reason}`);
          message.successful = false;
          message.error = reason;
          message.sentTimeMilliseconds = Date.now();
          return record(message);
        }

        message.successful = true;
        message.sentTimeMilliseconds = Date.now();

        if (!test) {
          await analytics.incrementSentCount(template?.id).catch((error) => {
            dLog(`Could not increment campaign send count: ${String(error)}`);
          });
        }

        console.log(`Message sent to ${target.nation}${test ? ' (test)' : ''}.`);
        return record(message);
      } catch (error) {
        const reason = describeError(error);
        const status = (error as {status?: number}).status;

        // A 4xx means P&W refused the request. A DNS/connect failure means the
        // request never left this machine. Both are safe to release. A timeout,
        // a 5xx, or a reset is ambiguous, so the reservation stays.
        if ((status !== undefined && status >= 400 && status < 500) || isUnsentNetworkFailure(error)) {
          await database.clearMessagedNation(nationId).catch((clearError) => {
            console.error(`Could not clear the reserved cooldown for #${nationId}:`, clearError);
          });
        } else {
          dLog(`Keeping the cooldown for #${nationId}: ambiguous failure.`);
        }

        message.successful = false;
        message.error = reason;
        message.sentTimeMilliseconds = Date.now();
        console.error(`Failed to message ${target.nation}: ${reason}`);
        return record(message);
      }
    } finally {
      this.inFlight.delete(nationId);
    }
  }

  /** Convenience wrapper for the composer. */
  async sendTest(input: {nation_id: number; nation: string; leader: string}, templateId?: string): Promise<SendResult> {
    return await this.sendMessage(input, {test: true, templateId});
  }
}

function record(message: Message): SendResult {
  const service = messagesSingleton;

  service.sentMessages.push(message);
  if (service.sentMessages.length > MAX_SENT_MESSAGES) {
    service.sentMessages.splice(0, service.sentMessages.length - MAX_SENT_MESSAGES);
  }

  events.emit('transmission', message);

  return {ok: message.successful, message, error: message.error};
}

function fail(message: Message, error: string): SendResult {
  message.successful = false;
  message.error = error;
  message.sentTimeMilliseconds = Date.now();
  dLog(`Blocked message: ${error}`);
  return record(message);
}

function isPermanentFailure(error?: string): boolean {
  if (!error) return false;
  return /in an alliance|60-hour cooldown|positive integer|No Politics & War API key|subject .*50 characters|cannot send a message to yourself|recipient does not exist|template is locked|REPLACE_WITH_INVITE|Template .* was not found/i
      .test(error);
}

/** Network failures that prove the request never reached Politics & War. */
const UNSENT_NETWORK_CODES = new Set([
  'ENOTFOUND',
  'EAI_AGAIN',
  'ECONNREFUSED',
  'EHOSTUNREACH',
  'ENETUNREACH',
]);

export function isUnsentNetworkFailure(error: unknown): boolean {
  const code = (error as {code?: unknown} | null)?.code;
  return typeof code === 'string' && UNSENT_NETWORK_CODES.has(code);
}

export interface PnwMessageResponse {
  success?: unknown;
  general_message?: unknown;
  message?: unknown;
  error?: unknown;
  /** Synthetic flag: the body could not be parsed, so the outcome is unknown. */
  unreadable?: boolean;
}

/**
 * P&W caps subjects at 50 characters *after* token expansion. Trimming here is
 * better than losing the send: a long nation name would otherwise make every
 * message fail validation.
 */
export function clampSubject(subject: string): string {
  const clean = subject.replace(/\s+/g, ' ').trim();
  if (clean.length <= SUBJECT_LIMIT) return clean;

  const cut = clean.slice(0, SUBJECT_LIMIT - 1);
  const lastSpace = cut.lastIndexOf(' ');
  const head = (lastSpace >= Math.floor(SUBJECT_LIMIT * 0.6) ? cut.slice(0, lastSpace) : cut).trimEnd();

  return `${head}…`;
}

/**
 * P&W returns `general_message` as either a string or an array of strings.
 * Both forms (and the common aliases) are flattened into one readable reason.
 */
export function rejectionReason(body: PnwMessageResponse | null | undefined): string | null {
  if (!body) return null;

  for (const candidate of [body.general_message, body.message, body.error]) {
    if (typeof candidate === 'string' && candidate.trim()) return candidate.trim();

    if (Array.isArray(candidate)) {
      const messages = candidate
          .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
          .map((item) => item.trim());

      if (messages.length > 0) return messages.join('; ');
    }
  }

  return null;
}

export function parseMessageResponse(body: unknown, text: string): PnwMessageResponse {
  if (body && typeof body === 'object') return body as PnwMessageResponse;

  if (typeof text === 'string' && text.trim().startsWith('{')) {
    try {
      return JSON.parse(text) as PnwMessageResponse;
    } catch {
      // Fall through to the unreadable-response case.
    }
  }

  if (typeof text === 'string' && /"success"\s*:\s*true/i.test(text)) {
    return {success: true};
  }

  return {success: false, general_message: 'Politics & War returned an unreadable response.', unreadable: true};
}

/**
 * True only when P&W answered and said no. An unreadable body, a timeout, or a
 * 5xx could still mean the message was delivered, so the cooldown stays.
 */
export function isDefinitiveRejection(body: PnwMessageResponse): boolean {
  if (isSuccessful(body) || body.unreadable) return false;
  return rejectionReason(body) !== null;
}

function isSuccessful(body: PnwMessageResponse): boolean {
  return body.success === true || body.success === 'true' || body.success === 1;
}

function describeError(error: unknown): string {
  if (error instanceof Error) {
    const withStatus = error as Error & {status?: number; response?: {body?: unknown}};
    const apiMessage = rejectionReason(withStatus.response?.body as PnwMessageResponse | undefined);

    if (apiMessage) return apiMessage;
    if (withStatus.status === 429) return 'Politics & War rate limit reached; try again shortly.';
    return error.message;
  }
  return String(error);
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const messagesSingleton = new Messages();

export default messagesSingleton;
