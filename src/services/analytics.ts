import {randomBytes} from 'crypto';
import {parse} from 'node-html-parser';

import {Campaign, CampaignLink} from '../interfaces/analytics';
import database from './database';
import state from './state';

/**
 * Campaign telemetry, kept entirely on this server.
 *
 * The upstream build posted pixels and short links to `t.bsnk.dev`. That made
 * every recipient's IP and every message click visible to a third party, and
 * the whole feature died with that service. Lazarus writes a 1x1 pixel and a
 * redirect through its own origin instead.
 */
class AnalyticsService {
  /**
   * Returns the latest campaign, creating a dated one if none exists.
   * Campaigns are the unit the dashboard groups sends and reads by.
   */
  async ensureCampaign(): Promise<Campaign> {
    const latest = await database.getLatestCampaign();
    if (latest) return latest;

    const name = `relay-${new Date().toISOString().slice(0, 10)}`;
    return await this.createCampaign(name);
  }

  async createCampaign(name: string): Promise<Campaign> {
    const clean = name.trim();

    if (!clean) throw new Error('Campaign name cannot be empty.');
    if (clean.length > 64) throw new Error('Campaign name is limited to 64 characters.');
    if (await database.getCampaign(clean)) {
      throw new Error(`A campaign named "${clean}" already exists.`);
    }

    const campaign: Campaign = {
      name: clean,
      createdTime: Date.now(),
      sentCount: 0,
      messagePixel: {
        id: newId(),
        readCount: 0,
        readHistory: [],
      },
      links: [],
    };

    await database.saveCampaign(campaign);
    return campaign;
  }

  async listCampaigns(): Promise<Campaign[]> {
    return await database.getCampaigns();
  }

  /** Adds one to the latest campaign's send counter, optionally per template. */
  async incrementSentCount(templateId?: string): Promise<void> {
    const campaign = await this.ensureCampaign();
    campaign.sentCount += 1;

    if (templateId) {
      campaign.templateSent ??= {};
      campaign.templateSent[templateId] = (campaign.templateSent[templateId] ?? 0) + 1;
    }

    await database.saveCampaign(campaign);
  }

  /**
   * Rewrites a message so that its links and opens report back here.
   * Returns the original HTML untouched when telemetry is off or when no
   * internet-reachable origin is configured (a localhost pixel would only
   * burn the recipient's bandwidth).
   */
  async instrumentMessage(html: string, templateId?: string): Promise<string> {
    if (!state.telemetryActive()) return html;

    const campaign = await this.ensureCampaign();
    const base = state.publicBaseUrl();

    const root = parse(html, {comment: true});

    for (const anchor of root.querySelectorAll('a')) {
      const href = anchor.getAttribute('href');
      if (!href || href.startsWith('#') || href.startsWith('mailto:')) continue;
      if (href.includes('"')) continue;

      const link = await this.getOrCreateLink(campaign, href, templateId);
      anchor.setAttribute('href', `${base}/t/l/${link.id}`);
    }

    const pixel = templateId ?
      this.getTemplatePixel(campaign, templateId) :
      campaign.messagePixel;

    if (templateId) await database.saveCampaign(campaign);

    const image = `<img src="${base}/t/p/${pixel.id}.gif" width="1" height="1" alt="" style="display:none" />`;
    return `${root.toString()}${image}`;
  }

  private getTemplatePixel(campaign: Campaign, templateId: string) {
    campaign.templatePixels ??= {};

    if (!campaign.templatePixels[templateId]) {
      campaign.templatePixels[templateId] = {
        id: newId(),
        readCount: 0,
        readHistory: [],
      };
    }

    return campaign.templatePixels[templateId];
  }

  private async getOrCreateLink(
      campaign: Campaign,
      url: string,
      templateId?: string,
  ): Promise<CampaignLink> {
    const existing = campaign.links.find((link) =>
      link.url === url && link.templateId === templateId);
    if (existing) return existing;

    const link: CampaignLink = {
      id: newId(),
      url,
      templateId,
      readCount: 0,
      readHistory: [],
    };

    campaign.links.push(link);
    await database.saveCampaign(campaign);
    return link;
  }

  /** Records an open and returns false when the pixel is unknown. */
  async recordPixelOpen(pixelId: string): Promise<boolean> {
    const campaign = await database.findCampaignByPixel(pixelId);
    if (!campaign) return false;

    await database.recordPixelRead(campaign, pixelId);
    return true;
  }

  /** Records a click and returns the destination URL, or null if unknown. */
  async recordLinkClick(linkId: string): Promise<string | null> {
    const campaign = await database.findCampaignByLink(linkId);
    if (!campaign) return null;

    const link = await database.recordLinkRead(campaign, linkId);
    return link?.url ?? null;
  }

  /** The tracking origin, for display in the composer. */
  trackingBase(): string {
    return state.publicBaseUrl();
  }
}

/** Compact, URL-safe, non-guessable ids. */
function newId(): string {
  return randomBytes(12).toString('hex');
}

export default new AnalyticsService();
