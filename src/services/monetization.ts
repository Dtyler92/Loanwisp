/**
 * Launch with every feature free. Advertising and paid upgrades require an
 * explicit future build-time opt-in after the owner approves monetization.
 */
export const monetizationEnabled =
  process.env.EXPO_PUBLIC_MONETIZATION_ENABLED === "true";
