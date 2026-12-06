import state from '../services/state';
import nationSearch from '../services/nationSearch';
import messages from '../services/messages';
import {hasPlaceholders, countLocks} from '../utilities/locks';
import {templatesReady} from '../utilities/templates';

const FIRST_SWEEP_DELAY_MS = 10_000;
const QUEUE_TICK_MS = 15_000;

/** The template must be fully reviewed before any sweep or send runs. */
function templateReady(): boolean {
  if (state.config.multiTemplateEnabled) {
    return templatesReady(state.config.templates);
  }

  return countLocks(state.config.messageHTML, state.config.messageSubject) === 0 &&
    !hasPlaceholders(state.config.messageHTML);
}

/**
 * Owns the two recurring loops.
 *
 * Scheduling is explicit (started after config is loaded) rather than a
 * module-import side effect, so the first run uses the saved interval instead
 * of the built-in default.
 */
class Scheduler {
  private searchTimer?: NodeJS.Timeout;
  private queueTimer?: NodeJS.Timeout;
  private stopped = true;

  start(): void {
    if (!this.stopped) return;
    this.stopped = false;

    this.scheduleSearch(FIRST_SWEEP_DELAY_MS);
    this.scheduleQueue(QUEUE_TICK_MS);
  }

  stop(): void {
    this.stopped = true;
    if (this.searchTimer) clearTimeout(this.searchTimer);
    if (this.queueTimer) clearTimeout(this.queueTimer);
    this.searchTimer = undefined;
    this.queueTimer = undefined;
  }

  private scheduleSearch(delay: number): void {
    if (this.stopped) return;

    this.searchTimer = setTimeout(async () => {
      try {
        if (state.isApplicationOn && templateReady()) await nationSearch.findNewNations();
      } catch (error) {
        console.error('Sweep loop failed:', error);
      } finally {
        this.scheduleSearch(state.config.updatePeriodMilliseconds);
      }
    }, Math.max(1_000, delay));
  }

  private scheduleQueue(delay: number): void {
    if (this.stopped) return;

    this.queueTimer = setTimeout(async () => {
      try {
        if (state.isApplicationOn && templateReady()) await messages.flushQueue();
      } catch (error) {
        console.error('Queue loop failed:', error);
      } finally {
        this.scheduleQueue(QUEUE_TICK_MS);
      }
    }, Math.max(1_000, delay));
  }
}

export default new Scheduler();
