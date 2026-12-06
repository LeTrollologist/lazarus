import {readFileSync, statSync, writeFileSync, existsSync} from 'fs';
import {join, resolve} from 'path';

import {ApiQuota, Config} from '../interfaces/types';
import {createDefaultConfig, mergeConfig} from '../config/defaults';
import {packageManifest} from '../utilities/paths';
import {hasPlaceholders, lockSummary} from '../utilities/locks';
import {readinessText, templateReadiness} from '../utilities/templates';

const DEFAULT_PORT = 8055;

interface SweepStatus {
  at: number | null;
  found: number;
  queued: number;
  error: string | null;
}

/**
 * Owns process-wide configuration and runtime state.
 */
class StateHandler {
  public config: Config = createDefaultConfig();
  public isApplicationOn = false;
  public isSetup = false;
  public debug = false;
  public headless = false;
  public port = DEFAULT_PORT;
  public host = '127.0.0.1';
  public workingDir = process.cwd();
  public serverVersion = packageManifest().version ?? '0.0.0';
  public apiQuota: ApiQuota = {used: 0, max: 0, remaining: 0, resetAfterSeconds: 0};
  public lastSweep: SweepStatus = {at: null, found: 0, queued: 0, error: null};
  public nationIDCache: number[] = [];
  /** Round-robin position for even multi-template rotation. */
  public templateCursor = 0;

  /**
   * Loads config and application state from the working directory.
   * Safe to call more than once; missing files are not an error.
   */
  initState(): void {
    this.loadConfig();
    this.loadApplicationState();
    this.applyEnvironmentOverrides();
  }

  /**
   * Docker/privacy deployments can supply these without editing config.json:
   *   PUBLIC_BASE_URL=https://relay.example.com
   *   BEHIND_PROXY=true
   */
  private applyEnvironmentOverrides(): void {
    const publicBaseUrl = process.env.PUBLIC_BASE_URL?.trim();
    if (publicBaseUrl) this.config.publicBaseUrl = publicBaseUrl.replace(/\/+$/, '');

    const behindProxy = process.env.BEHIND_PROXY?.trim().toLowerCase();
    if (behindProxy === '1' || behindProxy === 'true' || behindProxy === 'yes') {
      this.config.behindProxy = true;
    }
  }

  /**
   * Persists and activates a configuration. Values are merged and clamped so a
   * malformed request can never corrupt the stored config.
   */
  writeConfig(config: Config): Config {
    const merged = mergeConfig(config);
    this.config = merged;
    this.isSetup = merged.apiKey.length > 0;

    try {
      writeFileSync(join(this.workingDir, 'config.json'), JSON.stringify(merged, null, 2));
    } catch (error) {
      console.error('Cannot write config.json:', error);
    }

    return merged;
  }

  /** Persists only the on/off switch. */
  writeApplicationState(): void {
    try {
      writeFileSync(join(this.workingDir, 'state.json'), JSON.stringify({
        isApplicationOn: this.isApplicationOn,
        templateCursor: this.templateCursor,
      }));
    } catch (error) {
      console.error('Cannot write state.json:', error);
    }
  }

  private loadApplicationState(): void {
    try {
      const raw = readFileSync(join(this.workingDir, 'state.json'), 'utf8');
      const parsed = JSON.parse(raw) as {isApplicationOn?: unknown; templateCursor?: unknown};
      this.isApplicationOn = parsed.isApplicationOn === true;
      this.templateCursor = Number.isInteger(parsed.templateCursor) ?
        Math.max(0, Number(parsed.templateCursor)) :
        0;
    } catch {
      // First run: relay starts switched off.
      this.isApplicationOn = false;
      this.templateCursor = 0;
    }
  }

  /** Returns and persists the next even-rotation position. */
  nextTemplateCursor(): number {
    const current = this.templateCursor;
    this.templateCursor += 1;
    this.writeApplicationState();
    return current;
  }

  /** Human-readable readiness for all three template slots. */
  templatesStatus(): string {
    return readinessText(this.config.templates);
  }

  private loadConfig(): void {
    const configPath = join(this.workingDir, 'config.json');

    if (!existsSync(configPath)) {
      this.config = createDefaultConfig();
      this.isSetup = false;
      return;
    }

    try {
      const raw = readFileSync(configPath, 'utf8');
      this.config = mergeConfig(JSON.parse(raw));
      this.isSetup = this.config.apiKey.length > 0;
    } catch (error) {
      console.error('Cannot read config.json; falling back to defaults:', error);
      this.config = createDefaultConfig();
      this.isSetup = false;
    }
  }

  /** Turns the sweep loop on or off. */
  setApplicationOn(isOn: boolean): void {
    this.isApplicationOn = Boolean(isOn);
    this.writeApplicationState();
  }

  /** Records the API quota reported by the most recent P&W response. */
  updateApiQuota(quota: Partial<ApiQuota>): void {
    const max = Number(quota.max ?? this.apiQuota.max ?? 0);
    const remaining = Number(quota.remaining ?? this.apiQuota.remaining ?? 0);

    this.apiQuota = {
      max,
      remaining,
      used: quota.used ?? Math.max(0, max - remaining),
      resetAfterSeconds: quota.resetAfterSeconds ?? 0,
    };
  }

  /** Stores the result of the most recent nation sweep. */
  markSweep(result: {found: number; queued: number; error?: string | null}): void {
    this.lastSweep = {
      at: Date.now(),
      found: result.found,
      queued: result.queued,
      error: result.error ?? null,
    };
  }

  /** The origin used for tracking pixels and redirect links. */
  publicBaseUrl(): string {
    const configured = this.config.publicBaseUrl.trim().replace(/\/+$/, '');
    if (configured) return configured;
    return `http://localhost:${this.port}`;
  }

  /** True when tracking can actually be reached by a message recipient. */
  hasPublicBaseUrl(): boolean {
    const configured = this.config.publicBaseUrl.trim();
    return /^https?:\/\//i.test(configured) && !/localhost|127\.0\.0\.1|0\.0\.0\.0/i.test(configured);
  }

  /**
   * Telemetry is refused unless all three are true: it is enabled, the public
   * base URL is reachable, and the operator declares the relay is behind a
   * logging-free proxy. Without the proxy declaration the server never embeds
   * a pixel or rewrites a link.
   */
  telemetryActive(): boolean {
    return this.config.analyticsEnabled &&
      this.config.behindProxy &&
      this.hasPublicBaseUrl();
  }

  /** Human-readable problems surfaced in the dashboard. */
  warnings(): string[] {
    const warnings: string[] = [];

    if (this.config.multiTemplateEnabled) {
      const readiness = templateReadiness(this.config.templates);
      const unready = readiness.filter((entry) => !entry.ready);

      for (const entry of unready) {
        warnings.push(`${entry.name}: ${entry.issues.join(', ')}`);
      }
      if (unready.length > 0) {
        warnings.push(
            `Multi-template sending is blocked until all ${this.config.templates.length} templates are ready.`,
        );
      }
    } else {
      const locks = lockSummary(this.config.messageHTML, this.config.messageSubject);

      if (locks.count > 0) {
        warnings.push(
            `Message template contains ${locks.count} lock${locks.count === 1 ? '' : 's'}; ` +
            'sending is disabled until they are removed.',
        );
      }
      if (hasPlaceholders(this.config.messageHTML)) {
        warnings.push('Message template still contains REPLACE_WITH_INVITE.');
      }
    }

    if (!this.config.apiKey) warnings.push('No Politics & War API key is configured.');
    if (this.config.analyticsEnabled && !this.config.behindProxy) {
      warnings.push(
          'Telemetry is on but the relay is not declared behind a proxy; tracking is disabled.',
      );
    } else if (this.config.analyticsEnabled && !this.config.publicBaseUrl) {
      warnings.push('Telemetry is on but no public base URL is set; tracking is skipped.');
    } else if (this.config.analyticsEnabled && !this.hasPublicBaseUrl()) {
      warnings.push('Telemetry is on but the public base URL is not reachable from the internet.');
    }
    if (this.config.publicBaseUrl && !/^https?:\/\//i.test(this.config.publicBaseUrl)) {
      warnings.push('Public base URL must start with http:// or https://.');
    }

    return warnings;
  }

  setDebugMode(value: boolean): void {
    this.debug = value;
  }

  setHeadlessMode(value: boolean): void {
    this.headless = value;
  }

  setPort(port: number): void {
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error(`Invalid port: ${port}`);
    }
    this.port = port;
  }

  setHost(host: string): void {
    if (!host.trim()) throw new Error('Host cannot be empty');
    this.host = host.trim();
  }

  /**
   * Changes the directory holding config.json, state.json and the databases.
   * @throws when the path does not exist or is not a directory.
   */
  setWorkingDir(dir: string): void {
    const next = resolve(process.cwd(), dir);

    if (!statSync(next).isDirectory()) {
      throw new Error(`Not a directory: ${next}`);
    }

    this.workingDir = next;
  }
}

export default new StateHandler();
export {DEFAULT_PORT};
