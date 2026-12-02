import Datastore from 'nedb';
import {CampaignAnalytics} from '../interfaces/analytics';
import debugLog from '../utilities/debugLog';

/**
 * Manages anything to do with saving data to databases
 */
class DatabaseService {
  private analyticsDB!: Datastore;
  private analyticsDBLoaded = false;
  private recruitmentHistoryDB!: Datastore;

  /**
   * Sets up the databases for use
   */
  constructor() {
    this.analyticsDB = new Datastore({
      filename: 'analytics.db',
      autoload: true,
      onload: () => this.analyticsDBLoaded = true,
    });

    debugLog('loading databases.');

    this.recruitmentHistoryDB = new Datastore({
      filename: 'recruitment_history.db',
      autoload: true,
    });
  }

  /**
   * Saves updated analytics about a specific campaign
   * @param {CampaignAnalytics} analytics The analytics of a campaign
   * @param {string} name The name of the campaign
   */
  async saveCampaignAnalytics(analytics: CampaignAnalytics, name: string): Promise<undefined> {
    debugLog(`saving campaign analytics for ${name}`);

    return await new Promise((resolve, reject) => {
      this.analyticsDB.update({name: name}, analytics, {upsert: true}, (err) => {
        if (err) {
          reject(err);
          return;
        }

        resolve(undefined);
      });
    });
  }

  /**
   * Get's info about a campaign
   * @param {string} name The name of the campaign to retrieve
   */
  async getCampaignAnalytics(name: string): Promise<CampaignAnalytics | null> {
    return await new Promise((resolve, reject) => {
      this.analyticsDB.findOne({name: name}, (err, doc) => {
        if (err) reject(err);
        resolve(doc);
      });
    });
  }

  /**
   * Get's info about the current, latest campaign
   */
  async getLatestCampaign(): Promise<CampaignAnalytics | null> {
    return await new Promise((resolve, reject) => {
      this.analyticsDB.find({}).sort({createdTime: -1}).limit(1).exec((err, docs) => {
        if (err) reject(err);
        resolve(docs[0] || null);
      });
    });
  }

  /**
   * Returns all stored campaigns
   * @return {CampaignAnalytics[]} Each of the campaigns
   */
  getAllCampaigns(): CampaignAnalytics[] {
    return this.analyticsDB.getAllData().sort((a, b) => a.createdTime - b.createdTime);
  }

  /**
   * Records that a nation was sent a recruitment message
   * @param {number} nationId The nation ID
   * @param {number} timestamp Timestamp in ms (defaults to Date.now())
   */
  async recordMessagedNation(nationId: number, timestamp: number = Date.now()): Promise<void> {
    return await new Promise((resolve, reject) => {
      this.recruitmentHistoryDB.update(
          {nationId},
          {nationId, lastMessagedAt: timestamp},
          {upsert: true},
          (err) => {
            if (err) {
              reject(err);
              return;
            }
            resolve();
          },
      );
    });
  }

  /**
   * Checks if a nation was messaged within the cooldown window (default 60 hours per P&W rules)
   * @param {number} nationId The nation ID
   * @param {number} cooldownMs Cooldown duration in ms (default 60 hours)
   * @return {Promise<boolean>} True if messaged within cooldown window
   */
  async wasNationMessagedRecently(
      nationId: number,
      cooldownMs: number = 60 * 60 * 60 * 1000,
  ): Promise<boolean> {
    return await new Promise((resolve, reject) => {
      this.recruitmentHistoryDB.findOne({nationId}, (err, doc: {lastMessagedAt?: number} | null) => {
        if (err) {
          reject(err);
          return;
        }
        if (!doc || !doc.lastMessagedAt) {
          resolve(false);
          return;
        }
        resolve(Date.now() - doc.lastMessagedAt < cooldownMs);
      });
    });
  }
}

export default new DatabaseService();
