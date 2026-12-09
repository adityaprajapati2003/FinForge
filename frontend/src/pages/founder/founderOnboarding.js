export function hasCompleteFounderProfile(profile) {
  const startup = profile?.startup;
  return Boolean(
    profile?.display_name?.trim()
    && startup?.name?.trim()
    && startup?.stage?.trim()
    && startup?.subsector?.trim()
    && startup?.geography?.trim()
  );
}

export function hasRequiredFounderDocuments(decks, startupIdea) {
  return Boolean(decks?.length && startupIdea?.available);
}

export function getFounderOnboardingDestination(profile, decks, startupIdea) {
  if (!hasCompleteFounderProfile(profile)) return "/founder/profile";
  if (!hasRequiredFounderDocuments(decks, startupIdea)) return "/founder/documents";
  return null;
}
