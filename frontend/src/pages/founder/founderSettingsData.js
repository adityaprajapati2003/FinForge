import { request } from "../../api/client.js";

export async function fetchFounderSettingsData() {
  const [account, profile, decks, startupIdea, companyData, tickets] = await Promise.all([
    request("/auth/me"),
    request("/founders/me/profile"),
    request("/pitch-decks"),
    request("/founders/me/startup-idea"),
    request("/founders/me/company-data"),
    request("/support/tickets"),
  ]);
  const contactValues = Object.values(profile.contact_data || {});

  return {
    email: account.email,
    founderProfileSaved: Boolean(
      profile.display_name?.trim()
      || contactValues.some((value) => typeof value === "string" && value.trim()),
    ),
    startupName: profile.startup?.name || "",
    pitchDeckCount: decks.length,
    startupIdeaAvailable: startupIdea.available,
    salesPeriodCount: companyData.sales?.record_count || 0,
    testimonialCount: companyData.testimonials?.record_count || 0,
    supportTicketCount: tickets.length,
  };
}
