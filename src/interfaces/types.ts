/* eslint-disable */
/**
 * Domain types shared by the relay services and the HTTP layer.
 */

export interface Config {
  /** Politics & War API key (read + send-message). Stored locally only. */
  apiKey: string;
  /** Alliance name shown in the composer preview. */
  allianceName: string;
  /** Optional P&W alliance id, used for the in-game link token. */
  allianceId: string;
  /** Public origin used to build tracking links, e.g. https://relay.example.com */
  publicBaseUrl: string;
  messageSubject: string;
  messageHTML: string;
  /** Three template slots used when multiTemplateEnabled is on. */
  templates: MessageTemplate[];
  multiTemplateEnabled: boolean;
  templateMode: TemplateMode;
  /** Local open/click telemetry. Requires a reachable publicBaseUrl. */
  analyticsEnabled: boolean;
  /** Confirms the relay is behind a logging-free proxy that strips forwarding headers. */
  behindProxy: boolean;
  /** Global switch for Discord recruitment pings. */
  discordPingsEnabled: boolean;
  /** How often the nation sweep runs, in milliseconds. */
  updatePeriodMilliseconds: number;
  /** How long a nation waits in the queue before it is messaged, in ms. */
  queueTime: number;
  configVersion: string;
}

export type TemplateMode = 'even' | 'weighted';

export interface MessageTemplate {
  id: string;
  name: string;
  subject: string;
  html: string;
  weight: number;
}

export interface Nation {
  nation_id: number;
  nation: string;
  leader: string;
  alliance_id: number;
  alliance_position: string;
  score: number;
  v_mode: boolean;
  v_mode_turns: number;
  founded: string;
}

export type MessageTarget = Nation | {
  nation_id: number;
  nation: string;
  leader: string;
};

export interface Message {
  nation: MessageTarget;
  sentTimeMilliseconds: number;
  successful: boolean;
  error?: string;
  /** True when the message was sent from the composer rather than the queue. */
  test?: boolean;
  templateId?: string;
  templateName?: string;
}

export interface QueuedNation {
  nation: Nation;
  timeQueued: number;
  templateId?: string;
}

export interface SendResult {
  ok: boolean;
  message: Message;
  error?: string;
}

export interface SweepResult {
  ok: boolean;
  found: number;
  queued: number;
  duplicates: number;
  cooldown: number;
  error?: string;
}

export interface ApiQuota {
  used: number;
  max: number;
  remaining: number;
  resetAfterSeconds: number;
}

export interface AppData {
  applicationOn: boolean;
  isSetup: boolean;
  serverVersion: string;
  brand: {
    name: string;
    wordmark: string;
    alliance: string;
    tagline: string;
    motto: string;
    signature: string;
  };
  apiDetails: ApiQuota;
  messagedToday: number;
  tracking: {
    enabled: boolean;
    reachable: boolean;
    baseUrl: string;
  };
  locks: {
    count: number;
    labels: string[];
  };
  placeholders: boolean;
  templates: Array<{
    id: string;
    name: string;
    weight: number;
    issues: string[];
    ready: boolean;
  }>;
  queue: Array<{
    nation_id: number;
    nation: string;
    leader: string;
    score: number;
    queuedAt: number;
    dueAt: number;
    attempts?: number;
    ready?: boolean;
    templateId?: string;
    templateName?: string;
  }>;
  sentMessages: Message[];
  lastSweep: {
    at: number | null;
    found: number;
    queued: number;
    error: string | null;
  };
  warnings: string[];
}
