import {TransmissionNotice} from './format';

/**
 * Groups a burst of sends into one post. The timer resets on every add, so a
 * queue flush that lasts twenty seconds still produces a single summary.
 */
export class TransmissionBatcher {
  private buffer: TransmissionNotice[] = [];
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly windowMs: number,
    private readonly onFlush: (items: TransmissionNotice[]) => void,
  ) {}

  get size(): number {
    return this.buffer.length;
  }

  add(notice: TransmissionNotice): void {
    this.buffer.push(notice);
    this.reset();
  }

  flush(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }

    if (this.buffer.length === 0) return;

    const batch = this.buffer;
    this.buffer = [];
    this.onFlush(batch);
  }

  stop(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.buffer = [];
  }

  private reset(): void {
    if (this.timer) clearTimeout(this.timer);

    this.timer = setTimeout(() => {
      this.timer = null;
      this.flush();
    }, this.windowMs);

    this.timer.unref?.();
  }
}
