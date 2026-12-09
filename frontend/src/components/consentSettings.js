export const CONSENT_DISCLAIMER =
  "This platform offers decision support, not legal, tax, or investment advice.";

export const FOUNDER_CONSENTS = [
  ["profile_storage", "Save my founder and startup profile"],
  ["profile_discovery", "Let investors discover my public startup profile"],
  ["model_scoring", "Generate a 12-month fundraising outlook from my profile"],
  ["document_storage", "Store my uploaded pitch decks"],
];

export const INVESTOR_CONSENTS = [
  ["investor_matching", "Rank startups based on my investment preferences"],
  ["investor_discovery", "Share my investor profile and thesis with founders for discovery"],
  ["company_data_storage", "Store my uploaded company documents and analysis data"],
];

export function consentStatesFromRecords(items, purposes) {
  const states = Object.fromEntries(purposes.map((purpose) => [purpose, false]));
  items.forEach((item) => {
    if (Object.hasOwn(states, item.purpose)) states[item.purpose] = item.granted;
  });
  return states;
}
