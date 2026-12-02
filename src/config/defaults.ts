import {Config} from '../interfaces/types';

/**
 * The message a fresh install ships with. It is written in the alliance's
 * voice: clinical, brief, and honest about what a new nation is being offered.
 * `\(nation)` and `\(leader)` are replaced per recipient.
 */
export const DEFAULT_MESSAGE_HTML = String.raw`<p><strong>OPERATIVE,</strong></p>
<p>\(nation) was founded today. No alliance. No flag. No one watching your back.</p>
<p>Cerberus is a cell that acts when no one else will. We are rebuilding a
Network &mdash; nations, a bank, and a crew &mdash; and we are opening a file on
a small number of new operatives, not a crowd.</p>
<p>What the Network offers:</p>
<ul>
  <li>Protection while you grow, from people who answer.</li>
  <li>A warchest standard and training that keep you alive past your first war.</li>
  <li>A path into command for operatives who do the work.</li>
</ul>
<p>If you want the brief, reply to this message and ask for the file.</p>
<p>&mdash; The Illusive Man<br/>CERBERUS // THE MISSION FIRST</p>`;

export const DEFAULT_SUBJECT = String.raw`CERBERUS // New file: \(nation)`;

/** Politics & War rejects subjects longer than this after token expansion. */
export const SUBJECT_LIMIT = 50;

/** Milliseconds a nation is ignored after being messaged (P&W rule: 60 hours). */
export const MESSAGE_COOLDOWN_MS = 60 * 60 * 60 * 1000;

export const CONFIG_VERSION = 'v2.0';

export function createDefaultConfig(): Config {
  return {
    apiKey: '',
    allianceName: 'Cerberus',
    allianceId: '',
    publicBaseUrl: '',
    messageSubject: DEFAULT_SUBJECT,
    messageHTML: DEFAULT_MESSAGE_HTML,
    analyticsEnabled: false,
    updatePeriodMilliseconds: 180_000,
    queueTime: 300_000,
    configVersion: CONFIG_VERSION,
  };
}

/**
 * Merges an on-disk config over the defaults so that older files (or files
 * missing fields introduced in a later release) still load cleanly instead of
 * producing `undefined` values at runtime.
 */
export function mergeConfig(raw: unknown): Config {
  const base = createDefaultConfig();
  if (!raw || typeof raw !== 'object') return base;

  const input = raw as Partial<Config>;
  const merged: Config = {...base};

  if (typeof input.apiKey === 'string') merged.apiKey = input.apiKey.trim();
  if (typeof input.allianceName === 'string' && input.allianceName.trim()) {
    merged.allianceName = input.allianceName.trim();
  }
  if (typeof input.allianceId === 'string') merged.allianceId = input.allianceId.trim();
  if (typeof input.publicBaseUrl === 'string') merged.publicBaseUrl = input.publicBaseUrl.trim();
  if (typeof input.messageSubject === 'string') merged.messageSubject = input.messageSubject;
  if (typeof input.messageHTML === 'string') merged.messageHTML = input.messageHTML;
  if (typeof input.analyticsEnabled === 'boolean') merged.analyticsEnabled = input.analyticsEnabled;
  if (typeof input.updatePeriodMilliseconds === 'number' &&
      Number.isFinite(input.updatePeriodMilliseconds)) {
    merged.updatePeriodMilliseconds = clamp(input.updatePeriodMilliseconds, 60_000, 3_600_000);
  }
  if (typeof input.queueTime === 'number' && Number.isFinite(input.queueTime)) {
    merged.queueTime = clamp(input.queueTime, 60_000, 3_600_000);
  }

  merged.configVersion = CONFIG_VERSION;
  return merged;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(value)));
}
