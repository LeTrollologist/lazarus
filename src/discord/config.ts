export type NotifyMode = 'all' | 'batch' | 'off';

export interface DiscordSettings {
  token: string;
  channelId: string;
  guildId: string;
  pingRoleId: string;
  pingRoleName: string;
  adminRoleIds: string[];
  adminUserIds: string[];
  notify: NotifyMode;
  /** Quiet window: a burst is posted once this long passes without another send. */
  batchWindowMs: number;
  /** 0 disables the periodic analytics post. */
  analyticsIntervalMs: number;
}

function csv(value: string | undefined): string[] {
  return (value ?? '')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
}

function milliseconds(value: string | undefined, fallback: number, minimum = 1_000): number {
  if (!value) return fallback;

  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < minimum) return fallback;

  return Math.round(parsed);
}

/**
 * The Discord bot is entirely optional. Without DISCORD_TOKEN it stays off and
 * the rest of the relay behaves exactly as before.
 */
export function loadDiscordSettings(env: NodeJS.ProcessEnv = process.env): DiscordSettings | null {
  const token = env.DISCORD_TOKEN?.trim();
  if (!token) return null;

  const requested = env.DISCORD_NOTIFY?.trim().toLowerCase();
  const notify: NotifyMode = requested === 'all' || requested === 'off' || requested === 'batch' ?
    requested :
    'batch';

  return {
    token,
    channelId: env.DISCORD_CHANNEL_ID?.trim() ?? '',
    guildId: env.DISCORD_GUILD_ID?.trim() ?? '',
    pingRoleId: env.DISCORD_PING_ROLE_ID?.trim() ?? '',
    pingRoleName: env.DISCORD_PING_ROLE_NAME?.trim() || 'Recruitment Pings',
    adminRoleIds: csv(env.DISCORD_ADMIN_ROLE_IDS),
    adminUserIds: csv(env.DISCORD_ADMIN_USER_IDS),
    notify,
    batchWindowMs: milliseconds(env.DISCORD_BATCH_WINDOW_MS, 15_000),
    analyticsIntervalMs: env.DISCORD_ANALYTICS_INTERVAL_MS === '0' ?
      0 :
      milliseconds(env.DISCORD_ANALYTICS_INTERVAL_MS, 6 * 60 * 60 * 1000, 60_000),
  };
}
