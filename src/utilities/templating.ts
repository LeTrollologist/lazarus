import {MessageTarget} from '../interfaces/types';

const TOKENS = ['nation', 'leader', 'alliance', 'alliance_url'] as const;

export interface TemplateContext {
  allianceName: string;
  allianceId: string;
}

/**
 * Replaces the `\(token)` placeholders in a subject or message body.
 *
 * The syntax is deliberately a backslash and parentheses so that the tokens
 * survive P&W's message sanitiser and are obvious in the editor. Replacement
 * is literal (no regex) so nation names containing `$&` or `\` are safe.
 */
export function customizeMessage(template: string, target: MessageTarget, context: TemplateContext): string {
  const values: Record<(typeof TOKENS)[number], string> = {
    nation: target.nation,
    leader: target.leader,
    alliance: context.allianceName || 'the Network',
    alliance_url: context.allianceId ?
      `https://politicsandwar.com/alliance/id=${encodeURIComponent(context.allianceId)}` :
      'https://politicsandwar.com/alliance/rankings/',
  };

  let output = template;

  for (const token of TOKENS) {
    output = output.split(`\\(${token})`).join(values[token]);
  }

  return output;
}

/** Returns the tokens present in a template, for the editor's token hint. */
export function findTokens(template: string): string[] {
  return TOKENS.filter((token) => template.includes(`\\(${token})`));
}
