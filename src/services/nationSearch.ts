import state from './state';
import dLog from '../utilities/debugLog';
import superagent, {Response} from 'superagent';
import messages from './messages';
import database from './database';
import {NationAPICall} from '../interfaces/types';

interface GraphQLNation {
  id: string;
  nation_name: string;
  leader_name: string;
  alliance_id: string | number;
  alliance_position: string | number;
  score: number;
  vacation_mode_turns: number;
  date: string;
}

/**
 * Searches for new nations
 * They should be created today and show other traits of being new
 */
class NationSearchService {
  /**
   * Finds new nations via the Politics and War v3 GraphQL API
   */
  async findNewNations() {
    dLog(`Bar 3 is currently ${state.isApplicationOn ? 'on' : 'off'}`);
    if (!state.isApplicationOn) return;

    const todayUTC = new Date().toISOString().slice(0, 10);

    const query = `{
      nations(first: 50, max_score: 50, alliance_id: [0], vmode: false) {
        data {
          id
          nation_name
          leader_name
          alliance_id
          alliance_position
          score
          vacation_mode_turns
          date
        }
      }
    }`;

    const nationsRequest: Response | void = await superagent
        .post(`https://api.politicsandwar.com/graphql?api_key=${encodeURIComponent(state.config.apiKey)}`)
        .send({query})
        .accept('json')
        .catch((e) => {
          console.error('Cannot get nations!', e);
        });

    if (!nationsRequest) return;

    const body = nationsRequest.body;
    if (body.errors || !body.data || !body.data.nations || !Array.isArray(body.data.nations.data)) {
      console.error('Can\'t get nations! Check your config.', body.errors || '');
      dLog('API returned unsuccessful whilst getting nations.');
      return;
    }

    const rawNations: GraphQLNation[] = body.data.nations.data;
    const newNations: NationAPICall.Nation[] = rawNations
        .filter((n) => {
          const isUnaligned = Number(n.alliance_id) === 0;
          const notInVMode = n.vacation_mode_turns === 0;
          const createdToday = typeof n.date === 'string' && n.date.startsWith(todayUTC);
          return isUnaligned && notInVMode && createdToday;
        })
        .map((n) => ({
          nation_id: Number(n.id),
          nation: n.nation_name,
          leader: n.leader_name,
          alliance_id: Number(n.alliance_id),
          alliance_position: Number(n.alliance_position) || 0,
          score: n.score,
          v_mode: n.vacation_mode_turns > 0,
          v_mode_turns: n.vacation_mode_turns,
          founded: n.date,
        } as NationAPICall.Nation));

    if (newNations.length === 0) {
      dLog('No new unaligned nations created today.');
      return;
    }

    dLog(`API returned ${newNations.length} new unaligned nations for processing`);
    dLog(`Nation ID Cache is storing ${state.nationIDCache.length} nation IDs`);

    if (state.nationIDCache.length === 0) {
      state.updateNationIDCache(newNations);
      return;
    }

    for (const nation of newNations) {
      if (state.nationIDCache.includes(nation.nation_id)) continue;

      const messagedRecently = await database.wasNationMessagedRecently(nation.nation_id).catch(() => false);
      if (messagedRecently) {
        dLog(`Skipping ${nation.nation} (${nation.nation_id}): messaged within the last 60 hours.`);
        continue;
      }

      messages.addNationToQueue(nation);
    }

    state.updateNationIDCache(newNations);
  }
}

export default new NationSearchService();
