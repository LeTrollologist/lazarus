/**
 * Single source of truth for the product identity.
 *
 * The cluster is named after the Lazarus Project: in Mass Effect 2 it is the
 * programme that rebuilds a wreck into something that can fight again. That is
 * exactly what a recruitment relay does for a young alliance.
 */
export const BRAND = {
  /** Short product name, used in logs and the window title. */
  name: 'Lazarus',
  /** Uppercase wordmark used in the UI and terminal banner. */
  wordmark: 'LAZARUS',
  /** The alliance this build is themed for. */
  alliance: 'Cerberus',
  allianceNetwork: 'Cerberus Network',
  /** One-line descriptor. */
  tagline: 'Recruitment Relay',
  /** In-universe motto printed in the UI footer. */
  motto: 'The Mission First',
  /** Secondary line for terminals and headers. */
  signature: 'SR-2 NORMANDY // OMEGA-4 RELAY',
  repository: 'https://github.com/LeTrollologist/lazarus',
} as const;

export type Brand = typeof BRAND;
