import Datastore from 'nedb';
import {join} from 'path';

import {Campaign, RecruitmentHistoryEntry} from '../interfaces/analytics';

/** Maximum read timestamps kept per pixel/link. */
const MAX_READ_HISTORY = 500;

/**
 * Thin promise wrapper around the two NeDB collections.
 *
 * NeDB is callback-based and loads asynchronously, which the upstream server
 * raced on. `init()` resolves only after both files are loaded, and the HTTP
 * server waits for it before accepting requests.
 */
class DatabaseService {
  private campaigns!: Datastore<Campaign>;
  private history!: Datastore<RecruitmentHistoryEntry>;
  private ready: Promise<void> | null = null;
  private dir = '';

  /** Opens (or creates) the databases inside `dir`. Idempotent. */
  init(dir: string): Promise<void> {
    if (this.ready) return this.ready;

    this.dir = dir;
    this.campaigns = new Datastore<Campaign>({
      filename: join(dir, 'lazarus.db'),
      autoload: false,
    });
    this.history = new Datastore<RecruitmentHistoryEntry>({
      filename: join(dir, 'recruitment_history.db'),
      autoload: false,
    });

    this.ready = Promise.all([load(this.campaigns), load(this.history)]).then(() => undefined);
    return this.ready;
  }

  /** Resolves once both datastores are usable. */
  async whenReady(): Promise<void> {
    if (!this.ready) throw new Error('Database has not been initialised');
    await this.ready;
  }

  get directory(): string {
    return this.dir;
  }

  // ---------------------------------------------------------------- campaigns

  async saveCampaign(campaign: Campaign): Promise<void> {
    await this.whenReady();
    await new Promise<void>((resolve, reject) => {
      this.campaigns.update(
          {name: campaign.name},
          campaign,
          {upsert: true},
          (error) => error ? reject(error) : resolve(),
      );
    });
  }

  async getCampaigns(): Promise<Campaign[]> {
    await this.whenReady();
    return await new Promise<Campaign[]>((resolve, reject) => {
      this.campaigns.find({}).sort({createdTime: 1}).exec((error, docs: Campaign[]) => {
        if (error) {
          reject(error);
          return;
        }
        resolve(docs);
      });
    });
  }

  async getCampaign(name: string): Promise<Campaign | null> {
    await this.whenReady();
    return await new Promise<Campaign | null>((resolve, reject) => {
      this.campaigns.findOne({name}, (error, doc: Campaign | null) => {
        if (error) {
          reject(error);
          return;
        }
        resolve(doc ?? null);
      });
    });
  }

  async getLatestCampaign(): Promise<Campaign | null> {
    await this.whenReady();
    return await new Promise<Campaign | null>((resolve, reject) => {
      this.campaigns.find({}).sort({createdTime: -1}).limit(1).exec((error, docs: Campaign[]) => {
        if (error) {
          reject(error);
          return;
        }
        resolve(docs[0] ?? null);
      });
    });
  }

  async findCampaignByPixel(pixelId: string): Promise<Campaign | null> {
    await this.whenReady();
    const campaigns = await this.getCampaigns();

    return campaigns.find((campaign) =>
      campaign.messagePixel.id === pixelId ||
      Object.values(campaign.templatePixels ?? {}).some((pixel) => pixel.id === pixelId)) ?? null;
  }

  async findCampaignByLink(linkId: string): Promise<Campaign | null> {
    await this.whenReady();
    return await new Promise<Campaign | null>((resolve, reject) => {
      this.campaigns.findOne({'links.id': linkId}, (error, doc: Campaign | null) => {
        if (error) {
          reject(error);
          return;
        }
        resolve(doc ?? null);
      });
    });
  }

  /** Appends a read timestamp to a pixel and persists the campaign. */
  async recordPixelRead(campaign: Campaign, pixelId: string, timestamp = Date.now()): Promise<number> {
    let pixel: Campaign['messagePixel'] | undefined;

    if (campaign.messagePixel.id === pixelId) {
      pixel = campaign.messagePixel;
    } else {
      pixel = Object.values(campaign.templatePixels ?? {}).find((candidate) => candidate.id === pixelId);
    }

    if (!pixel) return 0;

    pixel.readCount += 1;
    pixel.readHistory.push(timestamp);
    pixel.readHistory = pixel.readHistory.slice(-MAX_READ_HISTORY);
    await this.saveCampaign(campaign);
    return pixel.readCount;
  }

  /** Appends a click timestamp to a link and persists the campaign. */
  async recordLinkRead(
      campaign: Campaign,
      linkId: string,
      timestamp = Date.now(),
  ): Promise<Campaign['links'][number] | null> {
    const link = campaign.links.find((candidate) => candidate.id === linkId);
    if (!link) return null;

    link.readCount += 1;
    link.readHistory.push(timestamp);
    link.readHistory = link.readHistory.slice(-MAX_READ_HISTORY);

    await this.saveCampaign(campaign);
    return link;
  }

  // ------------------------------------------------------- recruitment history

  /** Records that a nation received a message, starting its cooldown. */
  async recordMessagedNation(nationId: number, timestamp = Date.now()): Promise<void> {
    await this.whenReady();
    await new Promise<void>((resolve, reject) => {
      this.history.update(
          {nationId},
          {nationId, lastMessagedAt: timestamp},
          {upsert: true},
          (error) => error ? reject(error) : resolve(),
      );
    });
  }

  /** True when the nation was messaged inside the cooldown window. */
  async wasNationMessagedRecently(nationId: number, cooldownMs: number): Promise<boolean> {    await this.whenReady();
    return await new Promise<boolean>((resolve, reject) => {
      this.history.findOne({nationId}, (error, doc: RecruitmentHistoryEntry | null) => {
        if (error) {
          reject(error);
          return;
        }
        if (!doc?.lastMessagedAt) {
          resolve(false);
          return;
        }
        resolve(Date.now() - doc.lastMessagedAt < cooldownMs);
      });
    });
  }

  /**
   * Removes a reserved cooldown. Used only when P&W definitively rejects a
   * message, so the nation can be retried without risking a duplicate.
   */
  async clearMessagedNation(nationId: number): Promise<void> {
    await this.whenReady();
    await new Promise<void>((resolve, reject) => {
      this.history.remove({nationId}, {}, (error) => error ? reject(error) : resolve());
    });
  }

  /** Number of distinct nations messaged in the last 24 hours. */
  async countMessagedSince(since: number): Promise<number> {
    await this.whenReady();
    return await new Promise<number>((resolve, reject) => {
      this.history.count({lastMessagedAt: {$gte: since}}, (error, count: number) => {
        if (error) {
          reject(error);
          return;
        }
        resolve(count);
      });
    });
  }

  /** Drops history older than the P&W cooldown window; keeps the file small. */
  async pruneHistory(olderThanMs: number): Promise<number> {
    await this.whenReady();
    return await new Promise<number>((resolve, reject) => {
      this.history.remove(
          {lastMessagedAt: {$lt: Date.now() - olderThanMs}},
          {multi: true},
          (error, removed: number) => error ? reject(error) : resolve(removed),
      );
    });
  }

  /** Compacts both datafiles (called on shutdown). */
  async compact(): Promise<void> {
    if (!this.ready) return;
    await this.ready;
    this.campaigns.persistence.compactDatafile();
    this.history.persistence.compactDatafile();
  }
}

function load(datastore: Datastore<unknown>): Promise<void> {
  return new Promise((resolve, reject) => {
    datastore.loadDatabase((error) => error ? reject(error) : resolve());
  });
}

export default new DatabaseService();
