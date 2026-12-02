import yargs from 'yargs';
import {hideBin} from 'yargs/helpers';
import chalk from 'chalk';

import state from '../services/state';
import {BRAND} from '../brand';

/**
 * Parses CLI flags into the shared state object.
 *
 * The working directory is applied first because everything else (config,
 * state, databases) is relative to it.
 */
export function parseArguments(argv: string[] = hideBin(process.argv)): void {
  const parsed = yargs(argv)
      .scriptName('lazarus')
      .usage(`${BRAND.wordmark} — ${BRAND.tagline} for ${BRAND.allianceNetwork}`)
      .option('debug', {
        alias: 'd',
        type: 'boolean',
        default: false,
        description: 'Verbose logs; also skips opening the browser',
      })
      .option('headless', {
        alias: 'n',
        type: 'boolean',
        default: false,
        description: 'Do not open the dashboard in a browser',
      })
      .option('port', {
        alias: 'p',
        type: 'number',
        description: 'Port for the dashboard',
      })
      .option('host', {
        alias: 'H',
        type: 'string',
        description: 'Interface to bind (use 0.0.0.0 to expose on the LAN)',
      })
      .option('workingdir', {
        alias: 'w',
        type: 'string',
        description: 'Directory for config.json, state.json and the databases',
      })
      .strict()
      .help()
      .version(false)
      .parseSync();

  if (parsed.workingdir) {
    try {
      state.setWorkingDir(parsed.workingdir);
      console.log(chalk.green('Working directory:'), state.workingDir);
    } catch (error) {
      console.error(chalk.red('Invalid --workingdir:'), (error as Error).message);
      process.exit(1);
    }
  }

  if (parsed.debug) {
    state.setDebugMode(true);
    console.log('Debug logging enabled.');
  }

  if (parsed.headless) {
    state.setHeadlessMode(true);
    console.log('Headless mode enabled.');
  }

  if (typeof parsed.port === 'number') {
    try {
      state.setPort(parsed.port);
      console.log(`Port set to ${state.port}.`);
    } catch (error) {
      console.error(chalk.red('Invalid --port:'), (error as Error).message);
      process.exit(1);
    }
  }

  if (parsed.host) {
    try {
      state.setHost(parsed.host);
      console.log(`Binding to ${state.host}.`);
    } catch (error) {
      console.error(chalk.red('Invalid --host:'), (error as Error).message);
      process.exit(1);
    }
  }
}
