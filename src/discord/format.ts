import {Message} from '../interfaces/types';

export interface TransmissionNotice {
  ok: boolean;
  test: boolean;
  nation: string;
  leader: string;
  nationId: number;
  error?: string;
  time: number;
  templateId?: string;
  templateName?: string;
}

export interface TemplateCount {
  id: string;
  name: string;
  count: number;
}

export interface NationRef {
  name: string;
  nationId: number;
}

export interface BatchSummary {
  total: number;
  ok: number;
  failed: number;
  tests: number;
  names: string[];
  nations: NationRef[];
  failures: Array<{nation: string; nationId: number; error: string}>;
  templates: TemplateCount[];
}

/** Internal guard failures are not worth a Discord post. */
const IGNORED_FAILURES =
  /template is locked|already messaged|in flight|No Politics & War API key|positive integer|REPLACE_WITH_INVITE/i;

export function nationUrl(nationId: number): string {
  return `https://politicsandwar.com/nation/id=${nationId}`;
}

function escapeMarkdown(value: string): string {
  return value.replace(/([\\*_~`|>[\]()])/g, '\\$1');
}

/** `[Name](https://politicsandwar.com/nation/id=...)`, or plain text if no id. */
export function nationLink(name: string, nationId: number): string {
  const safe = escapeMarkdown(name);
  return nationId > 0 ? `[${safe}](${nationUrl(nationId)})` : safe;
}

export function toNotice(message: Message): TransmissionNotice {
  const target = message.nation as {nation_id?: number; nation?: string; leader?: string};

  return {
    ok: message.successful,
    test: Boolean(message.test),
    nation: target.nation ?? 'Unknown',
    leader: target.leader ?? 'Unknown',
    nationId: Number(target.nation_id ?? 0),
    error: message.error,
    time: message.sentTimeMilliseconds || Date.now(),
    templateId: message.templateId,
    templateName: message.templateName,
  };
}

export function isNotifiable(notice: TransmissionNotice): boolean {
  if (!notice.ok && IGNORED_FAILURES.test(notice.error ?? '')) return false;
  return true;
}

export function summarize(notices: TransmissionNotice[]): BatchSummary {
  const byId = new Map<number, NationRef>();
  const failures: BatchSummary['failures'] = [];

  for (const notice of notices) {
    if (!byId.has(notice.nationId)) {
      byId.set(notice.nationId, {name: notice.nation, nationId: notice.nationId});
    }

    if (!notice.ok) {
      failures.push({
        nation: notice.nation,
        nationId: notice.nationId,
        error: notice.error ?? 'Unknown error',
      });
    }
  }

  const nations = [...byId.values()];
  const templateCounts = new Map<string, TemplateCount>();

  for (const notice of notices) {
    if (!notice.templateId) continue;

    const entry = templateCounts.get(notice.templateId) ?? {
      id: notice.templateId,
      name: notice.templateName ?? notice.templateId,
      count: 0,
    };

    entry.count += 1;
    templateCounts.set(notice.templateId, entry);
  }

  return {
    total: notices.length,
    ok: notices.filter((notice) => notice.ok).length,
    failed: failures.length,
    tests: notices.filter((notice) => notice.test).length,
    names: [...new Set(nations.map((nation) => nation.name))],
    nations,
    failures,
    templates: [...templateCounts.values()],
  };
}

export function namesText(names: string[], limit = 8): string {
  if (names.length === 0) return '—';

  const shown = names.slice(0, limit).join(', ');
  return names.length > limit ? `${shown} +${names.length - limit} more` : shown;
}

/** Nation names hyperlinked to their Politics & War pages. */
export function nationLinksText(nations: NationRef[], limit = 8): string {
  if (nations.length === 0) return '—';

  const shown = nations
      .slice(0, limit)
      .map((nation) => nationLink(nation.name, nation.nationId))
      .join(', ');

  return nations.length > limit ? `${shown} +${nations.length - limit} more` : shown;
}

/** One linked nation per line, for batch embeds. */
export function nationLinksList(nations: NationRef[], limit = 10): string {
  if (nations.length === 0) return '—';

  const lines = nations
      .slice(0, limit)
      .map((nation) => `• ${nationLink(nation.name, nation.nationId)}`);

  if (nations.length > limit) lines.push(`• +${nations.length - limit} more`);

  return lines.join('\n');
}

export function failuresText(
    failures: Array<{nation: string; nationId?: number; error: string}>,
    limit = 5,
): string {
  if (failures.length === 0) return '—';

  const shown = failures
      .slice(0, limit)
      .map((failure) =>
        `**${nationLink(failure.nation, failure.nationId ?? 0)}** — ${failure.error}`)
      .join('\n');

  return failures.length > limit ? `${shown}\n+${failures.length - limit} more` : shown;
}
