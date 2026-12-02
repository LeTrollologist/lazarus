/**
 * Campaign and recruitment-history records.
 *
 * Tracking is local: a campaign owns its pixel and link ids, and reads are
 * written straight back into the same document. Nothing leaves this server.
 */
export interface CampaignPixel {
  id: string;
  readCount: number;
  readHistory: number[];
}

export interface CampaignLink extends CampaignPixel {
  url: string;
}

export interface Campaign {
  _id?: string;
  name: string;
  createdTime: number;
  sentCount: number;
  messagePixel: CampaignPixel;
  links: CampaignLink[];
}

export interface RecruitmentHistoryEntry {
  _id?: string;
  nationId: number;
  lastMessagedAt: number;
}
