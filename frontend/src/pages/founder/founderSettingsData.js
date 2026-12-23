import { request } from "../../api/client.js";

export async function fetchFounderSettingsData() {
  const results = await Promise.allSettled([
    request("/auth/me"),
    request("/founders/me/profile"),
    request("/pitch-decks"),
    request("/founders/me/startup-idea"),
    request("/founders/me/company-data"),
    request("/support/tickets"),
  ]);
  const [accountResult, profileResult, decksResult, ideaResult, companyResult, ticketsResult] = results;
  if (accountResult.status === "rejected") throw accountResult.reason;
  if (profileResult.status === "rejected") throw profileResult.reason;
  const account = accountResult.value;
  const profile = profileResult.value;
  const decks = decksResult.status === "fulfilled" ? decksResult.value : null;
  const startupIdea = ideaResult.status === "fulfilled" ? ideaResult.value : null;
  const companyData = companyResult.status === "fulfilled" ? companyResult.value : null;
  const tickets = ticketsResult.status === "fulfilled" ? ticketsResult.value : null;
  const contactValues = Object.values(profile.contact_data || {});

  return {
    email: account.email,
    emailVerified: Boolean(profile.email_verified),
    profilePhotoAvailable: Boolean(profile.profile_photo_available),
    displayName: profile.display_name || "",
    phone: profile.contact_data?.phone || "",
    location: profile.contact_data?.location || "",
    founderProfileSaved: Boolean(
      profile.display_name?.trim()
      || contactValues.some((value) => typeof value === "string" && value.trim()),
    ),
    startupName: profile.startup?.name || "",
    companyAdded: Boolean(profile.startup?.name),
    pitchDeckCount: decks?.length ?? null,
    startupIdeaAvailable: startupIdea?.available ?? null,
    salesPeriodCount: companyData?.sales?.record_count ?? (companyData ? 0 : null),
    testimonialCount: companyData?.testimonials?.record_count ?? (companyData ? 0 : null),
    supportTicketCount: tickets?.length ?? null,
    unavailableSections: results.flatMap((result, index) => result.status === "rejected" ? [
      ["pitch decks", "startup idea status", "company data", "support tickets"][index - 2],
    ] : []),
  };
}
