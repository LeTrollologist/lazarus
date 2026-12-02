import chalk from 'chalk';
import state from '../services/state';

/**
 * Logs only when `--debug` is on. Accepts any values so callers do not have to
 * stringify errors by hand.
 */
export default function debugLog(...args: unknown[]): void {
  if (!state.debug) return;

  const stamp = chalk.green(new Date().toLocaleTimeString());
  console.log(chalk.magenta('debug'), stamp, ...args.map((arg) => chalk.grey(String(arg))));
}
