import superagent from 'superagent';
import {existsSync, readFileSync, renameSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';

import state from './state';

export const RESOURCES = [
  'money',
  'food',
  'coal',
  'oil',
  'uranium',
  'lead',
  'iron',
  'bauxite',
  'gasoline',
  'munitions',
  'steel',
  'aluminum',
] as const;

export type Resource = (typeof RESOURCES)[number];
export type TaxKind = 'tax' | 'deposit' | 'other';
export type TaxRange = '24h' | '7d' | '30d';
export type TaxKindFilter = TaxKind | 'all';

export interface TaxRecord {
  id: string;
  date: string;
  timestamp: number;
  senderId: string;
  senderName: string;
  leaderName: string;
  note: string;
  taxId: string;
  kind: TaxKind;
  resources: Record<Resource, number>;
}

export interface TaxMember {
  id: string;
  name: string;
  leader: string;
  count: number;
  cash: number;
  taxes: number;
  deposits: number;
  resources: Record<Resource, number>;
}

export interface TaxDay {
  date: string;
  count: number;
  cash: number;
  resources: Record<Resource, number>;
}

export interface TaxSummary {
  count: number;
  members: number;
  cash: number;
  taxes: number;
  deposits: number;
  other: number;
  resources: Record<Resource, number>;
}

export interface TaxSnapshot {
  allianceId: string;
  allianceName: string;
  range: TaxRange;
  kind: TaxKindFilter;
  fetchedAt: number;
  stale: boolean;
  error?: string;
  summary: TaxSummary;
  byMember: TaxMember[];
  byDay: TaxDay[];
  records: TaxRecord[];
}

interface CachedTaxData {
  fetchedAt: number;
  allianceId: string;
  records: TaxRecord[];
}

const API_URL = 'https://api.politicsandwar.com/graphql';
const CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE_MAX_AGE_DAYS = 30;
const PAGE_SIZE = 500;
const MAX_PAGES = 20;
const MAX_RECORDS = 10_000;

export class TaxError extends Error {
  public readonly status: number;

  constructor(message: string, status = 502) {
    super(message);
    this.name = 'TaxError';
    this.status = status;
  }
}

function emptyResources(): Record<Resource, number> {
  return Object.fromEntries(RESOURCES.map((resource) => [resource, 0])) as Record<Resource, number>;
}

function number(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function apiDate(timestamp: number): string {
  return new Date(timestamp).toISOString().slice(0, 19).replace('T', ' ');
}

function dayKey(timestamp: number): string {
  return new Date(timestamp).toISOString().slice(0, 10);
}

export function classifyTaxKind(taxId: unknown, note: unknown): TaxKind {
  const id = String(taxId ?? '').trim();
  const text = String(note ?? '');

  if (id && id !== '0') return 'tax';
  if (/\btax(es)?\b/i.test(text)) return 'tax';
  if (/\bdeposit\b/i.test(text)) return 'deposit';
  return 'other';
}

export function aggregateTaxRecords(records: TaxRecord[]): {
  summary: TaxSummary;
  byMember: TaxMember[];
  byDay: TaxDay[];
} {
  const summary: TaxSummary = {
    count: records.length,
    members: 0,
    cash: 0,
    taxes: 0,
    deposits: 0,
    other: 0,
    resources: emptyResources(),
  };

  const members = new Map<string, TaxMember>();
  const days = new Map<string, TaxDay>();

  for (const record of records) {
    summary.taxes += record.kind === 'tax' ? 1 : 0;
    summary.deposits += record.kind === 'deposit' ? 1 : 0;
    summary.other += record.kind === 'other' ? 1 : 0;
    summary.cash += record.resources.money;

    for (const resource of RESOURCES) {
      summary.resources[resource] += record.resources[resource];
    }

    const member = members.get(record.senderId) ?? {
      id: record.senderId,
      name: record.senderName,
      leader: record.leaderName,
      count: 0,
      cash: 0,
      taxes: 0,
      deposits: 0,
      resources: emptyResources(),
    };

    member.count += 1;
    member.cash += record.resources.money;
    member.taxes += record.kind === 'tax' ? 1 : 0;
    member.deposits += record.kind === 'deposit' ? 1 : 0;

    for (const resource of RESOURCES) {
      member.resources[resource] += record.resources[resource];
    }

    members.set(record.senderId, member);

    const date = dayKey(record.timestamp);
    const day = days.get(date) ?? {
      date,
      count: 0,
      cash: 0,
      resources: emptyResources(),
    };

    day.count += 1;
    day.cash += record.resources.money;

    for (const resource of RESOURCES) {
      day.resources[resource] += record.resources[resource];
    }

    days.set(date, day);
  }

  summary.members = members.size;

  return {
    summary,
    byMember: [...members.values()].sort((a, b) => b.cash - a.cash || b.count - a.count),
    byDay: [...days.values()].sort((a, b) => a.date.localeCompare(b.date)),
  };
}

class Taxes {
  private cacheFile = '';
  private records: TaxRecord[] = [];
  private fetchedAt = 0;
  private cachedAllianceId = '';
  private loaded = false;
  private loading: Promise<void> | null = null;
  private loadError = '';

  async getSnapshot(options: {
    range?: TaxRange;
    kind?: TaxKindFilter;
    force?: boolean;
  } = {}): Promise<TaxSnapshot> {
    const range = options.range ?? '30d';
    const kind = options.kind ?? 'all';

    await this.ensure(options.force === true);

    if (this.records.length === 0 && this.loadError) {
      throw new TaxError(this.loadError);
    }

    const cutoff = Date.now() - (
      range === '24h' ? 24 * 60 * 60 * 1000 :
        range === '7d' ? 7 * 24 * 60 * 60 * 1000 :
          30 * 24 * 60 * 60 * 1000
    );

    const filtered = this.records.filter((record) =>
      record.timestamp >= cutoff && (kind === 'all' || record.kind === kind));
    const aggregate = aggregateTaxRecords(filtered);

    return {
      allianceId: state.config.allianceId,
      allianceName: state.config.allianceName,
      range,
      kind,
      fetchedAt: this.fetchedAt,
      stale: Boolean(this.loadError),
      error: this.loadError || undefined,
      ...aggregate,
      records: filtered,
    };
  }

  private async ensure(force: boolean): Promise<void> {
    this.loadCache();

    const allianceId = state.config.allianceId.trim();
    if (!allianceId) {
      throw new TaxError('Set the alliance ID in Settings before loading tax records.', 400);
    }

    if (!/^\d+$/.test(allianceId)) {
      throw new TaxError('The alliance ID must be numeric.', 400);
    }

    if (!state.config.apiKey) {
      throw new TaxError('A Politics & War API key is required to load tax records.', 400);
    }

    const fresh = this.fetchedAt > 0 &&
      Date.now() - this.fetchedAt < CACHE_TTL_MS &&
      this.cachedAllianceId === allianceId &&
      !this.loadError;

    if (!force && fresh) return;

    if (this.loading) {
      await this.loading;
      return;
    }

    this.loading = (async () => {
      try {
        const records = await this.fetchFromApi(allianceId);
        this.records = records;
        this.fetchedAt = Date.now();
        this.cachedAllianceId = allianceId;
        this.loadError = '';
        this.saveCache();
        console.log(`[taxes] loaded ${records.length} bank record(s) for alliance #${allianceId}`);
      } catch (error) {
        this.loadError = error instanceof Error ? error.message : String(error);
        console.error('[taxes] load failed:', this.loadError);
      } finally {
        this.loading = null;
      }
    })();

    await this.loading;
  }

  private async fetchFromApi(allianceId: string): Promise<TaxRecord[]> {
    const after = apiDate(Date.now() - CACHE_MAX_AGE_DAYS * 24 * 60 * 60 * 1000);
    let before: string | undefined;
    const seen = new Map<string, TaxRecord>();

    for (let page = 0; page < MAX_PAGES; page += 1) {
      const rows = await this.fetchPage(allianceId, after, before);

      for (const row of rows) {
        const record = this.normalize(row);
        if (!record || record.timestamp < Date.now() - CACHE_MAX_AGE_DAYS * 24 * 60 * 60 * 1000) {
          continue;
        }
        seen.set(record.id, record);
      }

      if (rows.length < PAGE_SIZE || seen.size >= MAX_RECORDS) break;

      const oldest = rows
          .map((row) => Date.parse(String(row.date ?? '')))
          .filter((value) => Number.isFinite(value))
          .sort((a, b) => a - b)[0];

      if (!oldest) break;

      const nextBefore = apiDate(oldest);
      if (nextBefore === before) break;
      before = nextBefore;
    }

    return [...seen.values()].sort((a, b) => b.timestamp - a.timestamp);
  }

  private async fetchPage(
      allianceId: string,
      after: string,
      before?: string,
  ): Promise<Array<Record<string, unknown>>> {
    const beforeArg = before ? `, before: "${before}"` : '';
    const query = `{
      bankrecs(rid: [${Number(allianceId)}], first: ${PAGE_SIZE}, after: "${after}"${beforeArg}) {
        data {
          id date money food coal oil uranium lead iron bauxite gasoline munitions steel aluminum
          tax_id note
          sender { id nation_name leader_name }
        }
      }
    }`;

    const response = await superagent
        .post(API_URL)
        .query({api_key: state.config.apiKey})
        .send({query})
        .timeout({response: 25_000});

    const body = response.body as {
      errors?: Array<{message?: string}>;
      data?: {bankrecs?: {data?: Array<Record<string, unknown>>}};
    };

    if (body.errors?.length) {
      throw new TaxError(
          `Politics & War rejected the tax query: ${body.errors.map((error) => error.message).join('; ')}`,
      );
    }

    return body.data?.bankrecs?.data ?? [];
  }

  private normalize(raw: Record<string, unknown>): TaxRecord | null {
    const sender = (raw.sender ?? {}) as Record<string, unknown>;
    const timestamp = Date.parse(String(raw.date ?? ''));
    const id = String(raw.id ?? '').trim();

    if (!id || !Number.isFinite(timestamp)) return null;

    const resources = emptyResources();
    for (const resource of RESOURCES) {
      resources[resource] = number(raw[resource]);
    }

    if (RESOURCES.every((resource) => resources[resource] === 0)) return null;

    const note = String(raw.note ?? '').trim();
    const taxId = String(raw.tax_id ?? '0');

    return {
      id,
      date: new Date(timestamp).toISOString(),
      timestamp,
      senderId: String(sender.id ?? '').trim(),
      senderName: String(sender.nation_name ?? `Nation ${sender.id ?? '?'}`),
      leaderName: String(sender.leader_name ?? ''),
      note,
      taxId,
      kind: classifyTaxKind(taxId, note),
      resources,
    };
  }

  private loadCache(): void {
    if (this.loaded) return;
    this.loaded = true;
    this.cacheFile = join(state.workingDir, 'tax-cache.json');

    if (!existsSync(this.cacheFile)) return;

    try {
      const raw = JSON.parse(readFileSync(this.cacheFile, 'utf8')) as CachedTaxData;
      if (!raw || !Array.isArray(raw.records) || !Number.isFinite(raw.fetchedAt)) return;

      this.records = raw.records;
      this.fetchedAt = raw.fetchedAt;
      this.cachedAllianceId = String(raw.allianceId ?? '');
    } catch (error) {
      console.error('[taxes] could not read tax-cache.json:', error);
    }
  }

  private saveCache(): void {
    try {
      const temporary = `${this.cacheFile}.tmp`;
      writeFileSync(temporary, JSON.stringify({
        fetchedAt: this.fetchedAt,
        allianceId: this.cachedAllianceId,
        records: this.records,
      }));
      renameSync(temporary, this.cacheFile);
    } catch (error) {
      console.error('[taxes] could not write tax-cache.json:', error);
    }
  }
}

export const taxes = new Taxes();
export default taxes;
