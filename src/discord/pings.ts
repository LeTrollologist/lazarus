/**
 * Role mention for transmission notifications.
 *
 * One ping per post, never for test-only batches. The role itself is the opt-out
 * mechanism: `/pings off` removes it from the member, so Discord excludes them
 * without the bot needing a list.
 */
export function pingMention(
    roleId: string | undefined,
    globallyEnabled: boolean,
    onlyTests = false,
): string | null {
  if (!roleId || !globallyEnabled || onlyTests) return null;
  return `<@&${roleId}>`;
}
