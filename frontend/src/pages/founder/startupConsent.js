export const EMPTY_STARTUP_DRAFT = {
  name: "",
  stage: "pre_seed",
  subsector: "",
  geography: "India",
  raise_amount: "",
  thesis: "",
  public: false,
};

export function startupDraftFromStartup(startup) {
  return {
    name: startup.name || "",
    stage: startup.stage || "pre_seed",
    subsector: startup.subsector || "",
    geography: startup.geography || "India",
    raise_amount: startup.raise_amount ?? "",
    thesis: startup.thesis || "",
    public: startup.profile_visibility === "public",
  };
}

export function updateStartupDraft(current, startup, target) {
  const savedDraft = current ?? (
    startup ? startupDraftFromStartup(startup) : EMPTY_STARTUP_DRAFT
  );
  if (target.name === "profile_visibility") {
    return { ...savedDraft, public: target.value === "public" };
  }
  return {
    ...savedDraft,
    [target.name]: target.type === "checkbox" ? target.checked : target.value,
  };
}

export function getMissingStartupConsent(error) {
  if (error.status !== 403) return null;
  return ["profile_storage", "profile_discovery"].find((purpose) =>
    error.message.includes(`Active ${purpose} consent is required`),
  ) || null;
}
