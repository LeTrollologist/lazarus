import {lookup} from 'dns/promises';
import {hostname} from 'os';
import open from 'open';

import state from './state';
import {BRAND} from '../brand';

/**
 * Prints the addresses the dashboard is reachable on and, unless suppressed,
 * opens the local one in the default browser.
 */
export async function announce(): Promise<void> {
  const localUrl = `http://localhost:${state.port}`;

  console.log(`\n  Dashboard: ${localUrl}`);

  if (state.host === '0.0.0.0' || state.host === '::') {
    const address = await lookup(hostname()).then((result) => result.address).catch(() => null);
    if (address) console.log(`  LAN:       http://${address}:${state.port}`);
  }

  if (state.debug || state.headless) {
    console.log('  Browser auto-open disabled (--debug or --headless).');
    return;
  }

  try {
    await open(localUrl);
  } catch (error) {
    console.error(`  Could not open a browser for ${BRAND.name}:`, error);
  }
}
