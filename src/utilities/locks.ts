/**
 * Locked-template support.
 *
 * A `<lock data-lock="...">...</lock>` block is an editor-only instruction.
 * The server refuses to sweep or send while any lock remains, and the preview
 * strips them so they never appear to a recipient.
 */

const LOCK_BLOCK = /<lock\b[^>]*>[\s\S]*?<\/lock\s*>/gi;
const LOCK_OPEN = /<lock\b[^>]*\/?>/gi;

export interface LockSummary {
  count: number;
  labels: string[];
}

/** Number of `<lock>` tags across the supplied fragments. */
export function countLocks(...fragments: string[]): number {
  return fragments.reduce(
      (total, fragment) => total + (fragment.match(/<lock\b/gi)?.length ?? 0),
      0,
  );
}

/** Removes every lock block and any stray opening/closing tag. */
export function stripLocks(html: string): string {
  return html.replace(LOCK_BLOCK, '').replace(LOCK_OPEN, '');
}

/** Lock count plus a human label per lock (from data-lock, title, or index). */
export function lockSummary(...fragments: string[]): LockSummary {
  const source = fragments.join('\n');
  const labels: string[] = [];

  for (const match of source.matchAll(/<lock\b([^>]*)>/gi)) {
    const attributes = match[1] ?? '';
    const label = /data-lock\s*=\s*"([^"]*)"/i.exec(attributes)?.[1] ??
      /title\s*=\s*"([^"]*)"/i.exec(attributes)?.[1];

    labels.push(label?.trim() || `Lock ${labels.length + 1}`);
  }

  return {count: labels.length, labels};
}

/**
 * True when an unsendable placeholder survives outside the lock blocks.
 * Checking the stripped HTML means the instruction text inside a lock does not
 * count once the lock itself has been removed.
 */
export function hasPlaceholders(html: string): boolean {
  return /REPLACE_WITH_INVITE|REPLACE_ME/i.test(stripLocks(html));
}
