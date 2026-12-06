import chalk from 'chalk';
import {join} from 'node:path';

import {createApp} from './api';
import {BRAND} from './brand';
import {discordBot} from './discord/bot';
import {loadEnvFile} from './env';
import scheduler from './jobs/scheduler';
import {parseArguments} from './loaders/arguments';
import database from './services/database';
import messages from './services/messages';
import {announce} from './services/openApp';
import state from './services/state';

const ORANGE = '#FF6B1A';

async function main(): Promise<void> {
  parseArguments();

  const envDirs = [state.workingDir, process.cwd()]
      .filter((dir, index, all) => all.indexOf(dir) === index);
  let envLoaded: string | null = null;

  for (const dir of envDirs) {
    if (loadEnvFile(dir) && !envLoaded) envLoaded = dir;
  }

  if (envLoaded) console.log(`[env] loaded ${join(envLoaded, '.env')}`);

  await database.init(state.workingDir);
  state.initState();
  messages.initQueue(state.workingDir);

  const app = createApp();
  const server = app.listen(state.port, state.host, () => {
    banner();
    void announce();
  });

  scheduler.start();
  void discordBot.start();

  const shutdown = (signal: string) => {
    console.log(`\n${signal} received; closing the relay.`);
    scheduler.stop();
    discordBot.stop();

    server.close(async () => {
      await database.compact().catch(() => undefined);
      process.exit(0);
    });

    // Do not hang forever on a stubborn keep-alive connection.
    setTimeout(() => process.exit(0), 3_000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

function banner(): void {
  console.log('');
  console.log(chalk.bold.hex(ORANGE)(`  ${BRAND.wordmark}`) + chalk.grey(`  v${state.serverVersion}`));
  console.log(chalk.white(`  ${BRAND.allianceNetwork} // ${BRAND.tagline}`));
  console.log(chalk.grey(`  ${BRAND.motto}`));
  console.log('');
  const telemetry = state.telemetryActive() ?
    state.publicBaseUrl() :
    (state.config.analyticsEnabled ? 'suppressed (proxy/public URL not configured)' : 'off');

  console.log(chalk.grey(`  working dir : ${state.workingDir}`));
  console.log(chalk.grey(`  api key     : ${state.config.apiKey ? 'configured' : 'not set'}`));
  console.log(chalk.grey(`  telemetry   : ${telemetry}`));
  console.log(chalk.grey(`  bound to    : ${state.host}:${state.port}`));
  console.log('');
}

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled promise rejection:', reason);
});

main().catch((error) => {
  console.error('Lazarus failed to start:', error);
  process.exitCode = 1;
});
