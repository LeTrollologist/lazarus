import {Config, MessageTemplate} from '../interfaces/types';

/**
 * The locked template a fresh install ships with.
 *
 * All four `<lock>` blocks sit above the message. They are editor-only review
 * notes: the composer lists them as a checklist, the preview shows them until
 * they are cleared, and the server refuses to sweep or send while any remain.
 * `REPLACE_WITH_INVITE` is also refused until replaced.
 */
export const DEFAULT_MESSAGE_HTML = String.raw`<lock data-lock="1 · Read before you send">
  <div style="background:#1a1208;border:1px solid #ff6b1a;color:#ffb38a;padding:12px;margin-bottom:8px;font-size:12px;line-height:1.55">
    <b style="color:#ff6b1a">LOCK 1 &mdash; READ BEFORE YOU SEND.</b><br>
    This is the default Cerberus template. It contains four &lt;lock&gt; blocks.
    Lazarus refuses to sweep or send while any remain. Clear each one with the
    checklist in the composer, or delete its block by hand. The preview shows
    these notes until they are cleared; they are never sent.
    <br><br>
    Guidance: keep the subject under 50 characters after \(nation) is
    substituted (Lazarus trims it, but a clean subject is better). Test against
    an allied or dedicated test nation: a test send starts the 60-hour cooldown
    for that nation too. Keep the message honest, specific, and short.
  </div>
</lock>

<lock data-lock="2 · Invite link">
  <div style="background:#1a1208;border:1px solid #ff6b1a;color:#ffb38a;padding:10px;margin-bottom:8px;font-size:11.5px;line-height:1.5">
    <b style="color:#ff6b1a">LOCK 2 &mdash; INVITE.</b><br>
    The button below must point at a permanent Discord invite (Server Settings
    &rarr; Invites). Open it in a private window to confirm it works, then clear
    this lock.
  </div>
</lock>

<lock data-lock="3 · Claims and links">
  <div style="background:#1a1208;border:1px solid #ff6b1a;color:#ffb38a;padding:10px;margin-bottom:8px;font-size:11.5px;line-height:1.5">
    <b style="color:#ff6b1a">LOCK 3 &mdash; CLAIMS AND LINKS.</b><br>
    Verify the alliance link (id=15788), the training and warchest claims, and
    the progression ladder. Do not promise grants, protection, or numbers the
    Directorate has not approved. Then clear this lock.
  </div>
</lock>

<lock data-lock="4 · Compliance check">
  <div style="background:#1a1208;border:1px solid #ff6b1a;color:#ffb38a;padding:10px;margin-bottom:14px;font-size:11.5px;line-height:1.5">
    <b style="color:#ff6b1a">LOCK 4 &mdash; COMPLIANCE CHECK.</b><br>
    Recipients must be newly founded and unaligned; Lazarus enforces the
    60-hour cooldown and records every send. No mass DMs, no scraping, no
    real-world politics. Cerberus is a non-commercial fan project. Clear this
    lock last.
  </div>
</lock>

<div style="background:#080b10;color:#e8edf2;padding:12px;font-family:Arial,sans-serif;line-height:1.5;border:1px solid #343b45">
  <div style="text-align:center;border-bottom:2px solid #ff6b1a;padding:10px">
    <div style="color:#ff6b1a;font-size:10px;letter-spacing:2px">CERBERUS NETWORK // SR-2 NORMANDY</div>
    <h2 style="color:#fff;margin:8px 0">THE NORMANDY IS CALLING.</h2>
    <b style="color:#ff9a5c">THE MISSION FIRST.</b>
  </div>

  <p style="text-align:center"><i>A small crew. A common purpose. Something worth building.</i></p>

  <p><b style="color:#ff8a45">Cerberus</b> is a compact alliance for players who want more than a place on a roster. Join a close-knit crew with a clear command, military training, and room to grow.</p>

  <p style="text-align:center">
    <a href="https://discord.gg/REPLACE_WITH_INVITE" style="display:inline-block;background:#ff6b1a;color:#080b10;padding:10px 18px;text-decoration:none;font-weight:bold">ENTER THE NORMANDY</a><br>
    <small>Join our Discord and open a dossier in #dossiers.</small>
  </p>

  <div style="border-left:3px solid #ff6b1a;padding:8px;margin:10px 0">
    <b style="color:#ff8a45">WHAT YOU'LL FIND ABOARD</b><br>
    &bull; Military training and coordinated operations.<br>
    &bull; Nation-building and economic guidance.<br>
    &bull; Progression: <b>Recruit &rarr; Operative &rarr; Cell Leader</b>.<br>
    &bull; A community where people know one another.
  </div>

  <div style="border-left:3px solid #626d7a;padding:8px;margin:10px 0">
    <b>WHAT WE ASK</b><br>
    Stay active, communicate when away, work toward your tier's MMR and warchest
    standards, and be willing to learn. No experience is required.
  </div>

  <p>We're not chasing numbers. We're building an alliance with its own identity and a future shaped by its members.</p>

  <hr style="border:0;border-top:1px solid #343b45">

  <p style="text-align:center;color:#ff8a45">
    <b>NO ONE GETS LEFT BEHIND.</b><br>
    <small><a href="https://politicsandwar.com/alliance/id=15788" style="color:#ff8a45">CERBERUS ON POLITICS &amp; WAR</a></small>
  </p>

  <p style="text-align:center;color:#5f6a76;font-size:9px;line-height:1.45;margin:10px 0 0">
    Cerberus is a non-commercial fan project, unaffiliated with Electronic Arts or BioWare.
  </p>
</div>`;

export const DEFAULT_SUBJECT = String.raw`The Normandy Calls \(nation)`;

export function createDefaultTemplates(): MessageTemplate[] {
  return Array.from({length: 3}, (_, index) => ({
    id: `rm${index + 1}`,
    name: `Recruitment ${index + 1}`,
    subject: DEFAULT_SUBJECT,
    html: DEFAULT_MESSAGE_HTML,
    weight: 1,
  }));
}

/**
 * Always returns exactly three slots with stable ids. Missing fields fall back
 * to the legacy single template so an older config upgrades without losing its
 * message.
 */
export function normalizeTemplates(
    raw: unknown,
    fallbackSubject: string,
    fallbackHtml: string,
): MessageTemplate[] {
  const list = Array.isArray(raw) ? raw : [];

  return Array.from({length: 3}, (_, index) => {
    const source = (list[index] ?? {}) as Partial<MessageTemplate>;
    const weight = Number(source.weight);

    return {
      id: `rm${index + 1}`,
      name: typeof source.name === 'string' && source.name.trim() ?
        source.name.trim().slice(0, 40) :
        `Recruitment ${index + 1}`,
      subject: typeof source.subject === 'string' ? source.subject : fallbackSubject,
      html: typeof source.html === 'string' ? source.html : fallbackHtml,
      weight: Number.isFinite(weight) ? clamp(weight, 1, 100) : 1,
    };
  });
}

/** Politics & War rejects subjects longer than this after token expansion. */
export const SUBJECT_LIMIT = 50;

/** Milliseconds a nation is ignored after being messaged (P&W rule: 60 hours). */
export const MESSAGE_COOLDOWN_MS = 60 * 60 * 60 * 1000;

export const CONFIG_VERSION = 'v2.6';

export function createDefaultConfig(): Config {
  return {
    apiKey: '',
    allianceName: 'Cerberus',
    allianceId: '',
    publicBaseUrl: '',
    messageSubject: DEFAULT_SUBJECT,
    messageHTML: DEFAULT_MESSAGE_HTML,
    templates: createDefaultTemplates(),
    multiTemplateEnabled: false,
    templateMode: 'even',
    analyticsEnabled: false,
    behindProxy: false,
    discordPingsEnabled: true,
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
  merged.templates = normalizeTemplates(input.templates, merged.messageSubject, merged.messageHTML);
  if (typeof input.multiTemplateEnabled === 'boolean') {
    merged.multiTemplateEnabled = input.multiTemplateEnabled;
  }
  if (input.templateMode === 'even' || input.templateMode === 'weighted') {
    merged.templateMode = input.templateMode;
  }
  if (typeof input.analyticsEnabled === 'boolean') merged.analyticsEnabled = input.analyticsEnabled;
  if (typeof input.behindProxy === 'boolean') merged.behindProxy = input.behindProxy;
  if (typeof input.discordPingsEnabled === 'boolean') {
    merged.discordPingsEnabled = input.discordPingsEnabled;
  }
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
