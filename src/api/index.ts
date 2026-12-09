import express from 'express';
import {join} from 'path';

import {Campaign} from '../interfaces/analytics';
import {BRAND} from '../brand';
import {Config} from '../interfaces/types';
import analytics from '../services/analytics';
import database from '../services/database';
import messages from '../services/messages';
import nationSearch from '../services/nationSearch';
import state from '../services/state';
import taxes, {TaxError, TaxKindFilter, TaxRange} from '../services/taxes';
import {publicDir} from '../utilities/paths';
import trackingRouter from './routers/tracking';
import {hasPlaceholders, lockSummary} from '../utilities/locks';
import {templateIssues} from '../utilities/templates';
import {normalizeTemplates} from '../config/defaults';

/**
 * Builds the HTTP surface. Kept separate from `listen` so tests can run the
 * app on an ephemeral port without the scheduler or the browser opener.
 */
export function createApp(): express.Express {
  const app = express();

  app.disable('x-powered-by');

  const saveConfig: express.RequestHandler = (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const next = configFromRequest(body);

    if (!next) {
      res.status(400).json({error: 'Invalid configuration payload.'});
      return;
    }

    const saved = state.writeConfig(next);
    res.json({ok: true, isSetup: state.isSetup, config: redact(saved)});
    return;
  };

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader(
        'Content-Security-Policy',
        "default-src 'self'; img-src 'self' data: https:; style-src 'self' 'unsafe-inline'; " +
        "script-src 'self'; connect-src 'self'; frame-src 'self'; base-uri 'none'; form-action 'self'",
    );
    next();
  });

  app.use(express.json({limit: '1mb'}));

  // --------------------------------------------------------------- read side

  app.get('/healthz', (req, res) => {
    res.json({ok: true, name: BRAND.name, version: state.serverVersion});
  });

  app.get('/api/appData', async (req, res) => {
    const messagedToday = await database
        .countMessagedSince(Date.now() - 24 * 60 * 60 * 1000)
        .catch(() => 0);

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      applicationOn: state.isApplicationOn,
      isSetup: state.isSetup,
      serverVersion: state.serverVersion,
      brand: {
        name: BRAND.name,
        wordmark: BRAND.wordmark,
        alliance: BRAND.alliance,
        tagline: BRAND.tagline,
        motto: BRAND.motto,
        signature: BRAND.signature,
      },
      apiDetails: state.apiQuota,
      queue: messages.queueSnapshot(),
      sentMessages: messages.sentMessages,
      messagedToday,
      lastSweep: state.lastSweep,
      warnings: state.warnings(),
      tracking: {
        enabled: state.telemetryActive(),
        reachable: state.hasPublicBaseUrl(),
        baseUrl: state.publicBaseUrl(),
      },
      locks: lockSummary(state.config.messageHTML, state.config.messageSubject),
      placeholders: hasPlaceholders(state.config.messageHTML),
      templates: state.config.templates.map((template) => ({
        id: template.id,
        name: template.name,
        weight: template.weight,
        issues: templateIssues(template),
        ready: templateIssues(template).length === 0,
      })),
    });
  });

  app.get('/api/taxes', async (req, res) => {
    const range: TaxRange = req.query.range === '24h' || req.query.range === '7d' ?
      req.query.range :
      '30d';
    const kind: TaxKindFilter = req.query.kind === 'tax' ||
      req.query.kind === 'deposit' ||
      req.query.kind === 'other' ?
      req.query.kind :
      'all';

    try {
      const snapshot = await taxes.getSnapshot({
        range,
        kind,
        force: req.query.refresh === '1',
      });
      res.json(snapshot);
    } catch (error) {
      const status = error instanceof TaxError ? error.status : 502;
      res.status(status).json({
        error: error instanceof Error ? error.message : 'Could not load tax records.',
      });
    }
  });

  app.get('/api/config', (req, res) => {    const {apiKey, ...rest} = state.config;

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ...rest,
      hasApiKey: apiKey.length > 0,
      apiKeyMasked: maskKey(apiKey),
    });
  });

  // -------------------------------------------------------------- write side

  app.post('/api/config', saveConfig);
  // Backwards-compatible alias for the original dashboard.
  app.post('/api/setConfig', saveConfig);

  app.post('/api/setApplicationState', (req, res) => {
    const value = req.body?.applicationOn;
    if (typeof value !== 'boolean') {
      res.status(400).json({error: 'applicationOn must be a boolean.'});
      return;
    }

    state.setApplicationOn(value);
    res.json({ok: true, applicationOn: state.isApplicationOn});
  });

  app.post('/api/sweep', async (req, res) => {
    const result = await nationSearch.findNewNations({force: true});
    res.json(result);
  });

  app.post('/api/sendMessage', async (req, res) => {
    const nationId = Number.parseInt(String(req.body?.nationID ?? ''), 10);

    if (!Number.isInteger(nationId) || nationId <= 0) {
      res.status(400).json({error: 'nationID must be a positive integer.'});
      return;
    }

    const result = await messages.sendTest({
      nation_id: nationId,
      nation: String(req.body?.nationName ?? 'Test Nation').slice(0, 80) || 'Test Nation',
      leader: String(req.body?.leaderName ?? 'Test Leader').slice(0, 80) || 'Test Leader',
    }, typeof req.body?.templateId === 'string' ? req.body.templateId : undefined);

    res.json({ok: result.ok, error: result.error ?? null});
  });

  app.post('/api/queue/clear', (req, res) => {
    const cleared = messages.clearQueue();
    res.json({ok: true, cleared});
  });

  app.get('/api/campaigns', async (req, res) => {
    const campaigns = await analytics.listCampaigns();
    res.setHeader('Cache-Control', 'no-store');
    res.json(campaigns.map(withTotals));
  });

  app.post('/api/campaigns', async (req, res) => {
    const name = String(req.body?.name ?? '').trim();

    if (!name) {
      res.status(400).json({error: 'Campaign name is required.'});
      return;
    }

    try {
      const campaign = await analytics.createCampaign(name);
      res.status(201).json(withTotals(campaign));
    } catch (error) {
      res.status(409).json({error: (error as Error).message});
    }
  });

  app.use('/t', trackingRouter);

  // ------------------------------------------------------------ static shell

  app.use(express.static(publicDir(), {index: false}));

  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api/') || req.path.startsWith('/t/')) {
      next();
      return;
    }

    res.sendFile(join(publicDir(), 'index.html'));
  });

  app.use('/api', (req, res) => {
    res.status(404).json({error: 'Unknown API route.'});
  });

  // Malformed JSON and unexpected handler failures both land here.
  app.use((error: Error & {status?: number}, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (res.headersSent) {
      next(error);
      return;
    }

    const status = error.status && error.status >= 400 ? error.status : 500;
    if (status >= 500) console.error('Request failed:', error);

    res.status(status).json({error: status >= 500 ? 'Internal server error.' : error.message});
  });

  return app;
}

/** Maps a request body onto a complete config, preserving the stored API key. */
function configFromRequest(body: Record<string, unknown>): Config | null {
  const current = state.config;

  const apiKey = typeof body.apiKey === 'string' && body.apiKey.trim() ?
    body.apiKey.trim() :
    current.apiKey;

  const subject = typeof body.messageSubject === 'string' ? body.messageSubject.trim() : current.messageSubject;
  const html = typeof body.messageHTML === 'string' ? body.messageHTML : current.messageHTML;
  const publicBaseUrl = typeof body.publicBaseUrl === 'string' ? body.publicBaseUrl.trim() : current.publicBaseUrl;

  if (!subject || subject.length > 300) return null;
  if (!html.trim() || html.length > 100_000) return null;
  if (apiKey.length > 200) return null;

  const templates = normalizeTemplates(body.templates, subject, html);
  if (templates.some((template) => !template.subject.trim() ||
      template.subject.length > 300 ||
      !template.html.trim() ||
      template.html.length > 100_000)) {
    return null;
  }

  if (publicBaseUrl) {
    try {
      const url = new URL(publicBaseUrl);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    } catch {
      return null;
    }
  }

  return {
    apiKey,
    allianceName: typeof body.allianceName === 'string' && body.allianceName.trim() ?
      body.allianceName.trim().slice(0, 60) :
      current.allianceName,
    allianceId: typeof body.allianceId === 'string' ? body.allianceId.trim().replace(/\D/g, '').slice(0, 12) : current.allianceId,
    publicBaseUrl: publicBaseUrl.replace(/\/+$/, ''),
    messageSubject: subject,
    messageHTML: html,
    templates,
    multiTemplateEnabled: typeof body.multiTemplateEnabled === 'boolean' ?
      body.multiTemplateEnabled :
      current.multiTemplateEnabled,
    templateMode: body.templateMode === 'weighted' || body.templateMode === 'even' ?
      body.templateMode :
      current.templateMode,
    analyticsEnabled: typeof body.analyticsEnabled === 'boolean' ? body.analyticsEnabled : current.analyticsEnabled,
    behindProxy: typeof body.behindProxy === 'boolean' ? body.behindProxy : current.behindProxy,
    discordPingsEnabled: typeof body.discordPingsEnabled === 'boolean' ?
      body.discordPingsEnabled :
      current.discordPingsEnabled,
    updatePeriodMilliseconds: typeof body.updatePeriodMilliseconds === 'number' ?
      body.updatePeriodMilliseconds :
      current.updatePeriodMilliseconds,
    queueTime: typeof body.queueTime === 'number' ? body.queueTime : current.queueTime,
    configVersion: current.configVersion,
  };
}

function redact(config: Config): Omit<Config, 'apiKey'> & {hasApiKey: boolean; apiKeyMasked: string} {
  const {apiKey, ...rest} = config;
  return {...rest, hasApiKey: apiKey.length > 0, apiKeyMasked: maskKey(apiKey)};
}

function maskKey(apiKey: string): string {
  if (!apiKey) return '';
  if (apiKey.length <= 4) return '••••';
  return `••••${apiKey.slice(-4)}`;
}

function withTotals(campaign: Campaign) {
  const linkReads = campaign.links.reduce((sum, link) => sum + link.readCount, 0);
  const templateOpens = Object.values(campaign.templatePixels ?? {})
      .reduce((sum, pixel) => sum + pixel.readCount, 0);
  const opens = campaign.messagePixel.readCount + templateOpens;
  const sent = campaign.sentCount;

  const templateIds = new Set<string>([
    ...Object.keys(campaign.templateSent ?? {}),
    ...Object.keys(campaign.templatePixels ?? {}),
    ...campaign.links.map((link) => link.templateId).filter((id): id is string => Boolean(id)),
  ]);

  const templates = [...templateIds].map((id) => ({
    id,
    name: state.config.templates.find((template) => template.id === id)?.name ?? id,
    sent: campaign.templateSent?.[id] ?? 0,
    opens: campaign.templatePixels?.[id]?.readCount ?? 0,
    clicks: campaign.links
        .filter((link) => link.templateId === id)
        .reduce((sum, link) => sum + link.readCount, 0),
  }));

  return {
    ...campaign,
    opens,
    reads: opens + linkReads,
    linkReads,
    openRate: sent > 0 ? Math.round((opens / sent) * 100) : 0,
    clickRate: sent > 0 ? Math.round((linkReads / sent) * 100) : 0,
    templates,
  };
}
