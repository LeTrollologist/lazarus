import {MessageTemplate, TemplateMode} from '../interfaces/types';
import {countLocks, hasPlaceholders} from './locks';

export interface TemplateReadiness {
  id: string;
  name: string;
  issues: string[];
  ready: boolean;
}

export function templateIssues(template: MessageTemplate): string[] {
  const issues: string[] = [];

  if (!template.subject.trim()) issues.push('empty subject');
  if (!template.html.trim()) issues.push('empty message');

  const locks = countLocks(template.html, template.subject);
  if (locks > 0) issues.push(`${locks} lock${locks === 1 ? '' : 's'}`);

  if (hasPlaceholders(template.html)) issues.push('invite placeholder');

  return issues;
}

export function templateReadiness(templates: MessageTemplate[]): TemplateReadiness[] {
  return templates.map((template) => {
    const issues = templateIssues(template);
    return {
      id: template.id,
      name: template.name,
      issues,
      ready: issues.length === 0,
    };
  });
}

export function templatesReady(templates: MessageTemplate[]): boolean {
  return templates.every((template) => templateIssues(template).length === 0);
}

export function readinessText(templates: MessageTemplate[]): string {
  const unready = templateReadiness(templates).filter((entry) => !entry.ready);
  if (unready.length === 0) return 'All templates ready';

  return unready
      .map((entry) => `${entry.name}: ${entry.issues.join(', ')}`)
      .join(' · ');
}

/**
 * Returns the slot for the next nation.
 * `even` uses the persistent cursor; `weighted` uses the configured weights.
 */
export function chooseTemplateIndex(
    templates: MessageTemplate[],
    mode: TemplateMode,
    cursor: number,
    random: () => number = Math.random,
): number {
  if (templates.length === 0) return 0;

  if (mode === 'weighted') {
    const total = templates.reduce((sum, template) => sum + Math.max(1, template.weight), 0);
    let roll = random() * total;

    for (let index = 0; index < templates.length; index += 1) {
      roll -= Math.max(1, templates[index].weight);
      if (roll < 0) return index;
    }

    return templates.length - 1;
  }

  return Math.abs(Math.trunc(cursor)) % templates.length;
}
