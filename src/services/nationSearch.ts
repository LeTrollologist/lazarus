import superagent, {Response} from 'superagent';

import {Nation, SweepResult} from '../interfaces/types';
import messages from './messages';
import database from './database';
import state from './state';
import dLog from '../utilities/debugLog';
import {MESSAGE_COOLDOWN_MS} from '../config/defaults';
import {hasPlaceholders, lockSummary} from '../utilities/locks';
import {readinessText, templatesReady} from '../utilities/templates';

/** Only nations at or below this score are plausible new players. */
export const MAX_SCORE = 50;
/** How far back a nation still counts as new. */
export const NEW_NATION_WINDOW_MS = 24 * 60 * 60 * 1000;
/** The API returns at most this many nations per page. */
const PAGE_SIZE = 100;
/** Hard cap on pages per sweep to protect the daily request budget. */
const MAX_PAGES = 2;

interface GraphQLNation {
  id: string;
  nation_name: string | null;
  leader_name: string | null;
  alliance_id: string | null;
  alliance_position: string | null;
  score: number | null;
  vmode: number | null;
  date: string | null;
}

interface NationsPage {
  data: GraphQLNation[];
  paginatorInfo?: {
    hasMorePages?: boolean;
    currentPage?: number;
    lastPage?: number;
    total?: number;
  };
}

/**
 * Finds newly founded, unaligned nations and hands them to the send queue.
 *
 * The v3 GraphQL schema is the source of truth here: a nation's vacation flag
 * is `vmode` (Int), not `vacation_mode_turns`. The previous implementation
 * asked for a field that does not exist, so every sweep failed with a GraphQL
 * error before it could queue anything.
 */
class NationSearchService {
  async findNewNations(options: {force?: boolean} = {}): Promise<SweepResult> {
    if (!state.isApplicationOn && !options.force) {
      dLog('Sweep skipped: relay is off.');
      return {ok: true, found: 0, queued: 0, duplicates: 0, cooldown: 0};
    }

    if (!state.config.apiKey) {
      const error = 'No Politics & War API key configured.';
      state.markSweep({found: 0, queued: 0, error});
      return {ok: false, found: 0, queued: 0, duplicates: 0, cooldown: 0, error};
    }

    if (state.config.multiTemplateEnabled) {
      if (!templatesReady(state.config.templates)) {
        const error = `Multi-template sending is blocked: ${readinessText(state.config.templates)}`;
        state.markSweep({found: 0, queued: 0, error});
        console.error(error);
        return {ok: false, found: 0, queued: 0, duplicates: 0, cooldown: 0, error};
      }
    } else {
      const locks = lockSummary(state.config.messageHTML, state.config.messageSubject);
      if (locks.count > 0) {
        const error = `Message template is locked (${locks.count}); remove the <lock> blocks before sweeping.`;
        state.markSweep({found: 0, queued: 0, error});
        console.error(error);
        return {ok: false, found: 0, queued: 0, duplicates: 0, cooldown: 0, error};
      }

      if (hasPlaceholders(state.config.messageHTML)) {
        const error = 'Message template still contains REPLACE_WITH_INVITE; replace it before sweeping.';
        state.markSweep({found: 0, queued: 0, error});
        console.error(error);
        return {ok: false, found: 0, queued: 0, duplicates: 0, cooldown: 0, error};
      }
    }

    const now = Date.now();
    const cutoff = now - NEW_NATION_WINDOW_MS;
    const collected: GraphQLNation[] = [];

    for (let page = 1; page <= MAX_PAGES; page++) {
      dLog(`Sweeping page ${page}.`);

      const result = await this.fetchPage(page).catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        console.error('Cannot fetch nations from P&W:', message);
        return {error: message} as const;
      });

      if ('error' in result) {
        state.markSweep({found: 0, queued: 0, error: result.error});
        return {
          ok: false, found: 0, queued: 0, duplicates: 0, cooldown: 0, error: result.error,
        };
      }

      const nations = result.data ?? [];
      collected.push(...nations);

      if (nations.length < PAGE_SIZE) break;

      const oldest = nations.reduce((min, nation) => {
        const time = parseGameDate(nation.date ?? '');
        return time !== null && (min === null || time < min) ? time : min;
      }, null as number | null);

      // If the oldest result is already outside the window, deeper pages can
      // only be older still (the query is ordered DATE DESC).
      if (oldest !== null && oldest < cutoff) break;
      if (result.paginatorInfo?.hasMorePages === false) break;
    }

    const eligible = collected.filter((nation) => isEligibleNation(nation, now));

    let queued = 0;
    let duplicates = 0;
    let cooldown = 0;

    for (const raw of eligible) {
      const nation = toNation(raw);

      if (messages.queueSnapshot().some((entry) => entry.nation_id === nation.nation_id)) {
        duplicates += 1;
        continue;
      }

      const recently = await database
          .wasNationMessagedRecently(nation.nation_id, MESSAGE_COOLDOWN_MS)
          .catch(() => false);

      if (recently) {
        cooldown += 1;
        continue;
      }

      if (messages.enqueue(nation)) {
        queued += 1;
      } else {
        duplicates += 1;
      }
    }

    const summary = {found: eligible.length, queued, duplicates, cooldown};
    state.markSweep({found: summary.found, queued: summary.queued, error: null});

    console.log(
        `Sweep complete: ${summary.found} new nation(s), ${summary.queued} queued, ` +
        `${summary.duplicates} already queued, ${summary.cooldown} in cooldown.`,
    );

    return {ok: true, ...summary};
  }

  private async fetchPage(page: number): Promise<NationsPage> {
    const query = `{
      nations(
        first: ${PAGE_SIZE},
        page: ${page},
        max_score: ${MAX_SCORE},
        vmode: false,
        orderBy: [{column: DATE, order: DESC}]
      ) {
        data {
          id
          nation_name
          leader_name
          alliance_id
          alliance_position
          score
          vmode
          date
        }
        paginatorInfo {
          hasMorePages
          currentPage
          lastPage
          total
        }
      }
    }`;

    const response: Response = await superagent
        .post('https://api.politicsandwar.com/graphql')
        .query({api_key: state.config.apiKey})
        .send({query})
        .accept('json')
        .timeout({response: 15_000, deadline: 25_000});

    this.recordQuota(response);

    const body = response.body as {
      errors?: Array<{message?: string}>;
      data?: {nations?: NationsPage};
    };

    if (body.errors?.length) {
      throw new Error(body.errors.map((error) => error.message).filter(Boolean).join('; ') ||
        'Politics & War returned a GraphQL error.');
    }

    if (!body.data?.nations || !Array.isArray(body.data.nations.data)) {
      throw new Error('Politics & War returned an unexpected response for the nations query.');
    }

    return body.data.nations;
  }

  private recordQuota(response: Response): void {
    const headers = response.headers as Record<string, string | undefined>;
    const limit = numberOrNull(headers['x-ratelimit-limit']);
    const remaining = numberOrNull(headers['x-ratelimit-remaining']);
    const reset = numberOrNull(headers['x-ratelimit-reset-after']);

    if (remaining === null) {
      state.updateApiQuota({used: state.apiQuota.used + 1, max: state.apiQuota.max, remaining: state.apiQuota.remaining});
      return;
    }

    state.updateApiQuota({
      max: limit ?? state.apiQuota.max,
      remaining,
      used: limit !== null ? Math.max(0, limit - remaining) : state.apiQuota.used + 1,
      resetAfterSeconds: reset ?? 0,
    });
  }
}

/** Parses the v3 `DateTimeAuto` scalar, which is game time (UTC) without a zone. */
export function parseGameDate(value: string): number | null {
  if (!value) return null;

  const trimmed = value.trim();
  const bare = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?(\.\d+)?$/.test(trimmed);
  const withZone = bare ? `${trimmed.replace(' ', 'T')}Z` : trimmed;
  // Date.parse only guarantees millisecond precision; trim any longer fraction.
  const normalized = withZone.replace(/(\.\d{3})\d+(?=Z|[+-]\d{2}:?\d{2}|$)/, '$1');

  const parsed = Date.parse(normalized);
  return Number.isNaN(parsed) ? null : parsed;
}

/** True for unaligned, non-vacation, low-score nations founded inside the window. */
export function isEligibleNation(nation: GraphQLNation, now = Date.now()): boolean {
  const score = Number(nation.score);
  if (!Number.isFinite(score) || score > MAX_SCORE) return false;

  // `vmode` is an Int in the schema; accept either 0 or "0".
  if (Number(nation.vmode) !== 0) return false;

  // Unaligned nations come back as null, 0, or "0" depending on the resolver.
  if (nation.alliance_id !== null && nation.alliance_id !== undefined) {
    const alliance = Number(nation.alliance_id);
    if (Number.isFinite(alliance) && alliance > 0) return false;
  }

  const founded = parseGameDate(nation.date ?? '');
  if (founded === null) return false;

  return founded >= now - NEW_NATION_WINDOW_MS && founded <= now + 5 * 60 * 1000;
}

function toNation(raw: GraphQLNation): Nation {
  return {
    nation_id: Number(raw.id),
    nation: raw.nation_name ?? '(unnamed)',
    leader: raw.leader_name ?? '(unknown)',
    alliance_id: Number(raw.alliance_id ?? 0) || 0,
    alliance_position: raw.alliance_position ?? '',
    score: Number(raw.score ?? 0),
    v_mode: Number(raw.vmode) > 0,
    v_mode_turns: Number(raw.vmode ?? 0),
    founded: raw.date ?? '',
  };
}

function numberOrNull(value: string | undefined): number | null {
  if (value === undefined) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export default new NationSearchService();
