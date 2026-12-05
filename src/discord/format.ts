import {Message} from '../interfaces/types';

export interface TransmissionNotice {
  ok: boolean;
  test: boolean;
  nation: string;
  leader: string;
  nationId: number;
  error?: string;
  time: number;
}

export interface BatchSummary {
  total: number;
  ok: number;
  failed: number;
  tests: number;
  names: string[];
  failures: Array<{nation: string; error: string}>;
}

/** Internal guard failures are not worth a Discord post. */
const IGNORED_FAILURES =
  /template is locked|already messaged|in flight|No Politics & War API key|positive integer|REPLACE_WITH_INVITE/i;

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
  };
}

export function isNotifiable(notice: TransmissionNotice): boolean {
  if (!notice.ok && IGNORED_FAILURES.test(notice.error ?? '')) return false;
  return true;
}

export function summarize(notices: TransmissionNotice[]): BatchSummary {
  const names = [...new Set(notices.map((notice) => notice.nation))];
  const failures = notices
      .filter((notice) => !notice.ok)
      .map((notice) => ({nation: notice.nation, error: notice.error ?? 'Unknown error'}));

  return {
    total: notices.length,
    ok: notices.filter((notice) => notice.ok).length,
    failed: failures.length,
    tests: notices.filter((notice) => notice.test).length,
    names,
    failures,
  };
}

export function namesText(names: string[], limit = 8): string {
  if (names.length === 0) return '—';

  const shown = names.slice(0, limit).join(', ');
  return names.length > limit ? `${shown} +${names.length - limit} more` : shown;
}

export function failuresText(
    failures: Array<{nation: string; error: string}>,
    limit = 5,
): string {
  if (failures.length === 0) return '—';

  const shown = failures
      .slice(0, limit)
      .map((failure) => `**${failure.nation}** — ${failure.error}`)
      .join('\n');

  return failures.length > limit ? `${shown}\n+${failures.length - limit} more` : shown;
}
