export function validateRegistration(values) {
  const errors = {};
  const name = (values.displayName || "").trim();
  const email = (values.email || "").trim();

  if (!name) errors.displayName = "Enter your full name.";
  else if (name.length > 120) errors.displayName = "Your name must be 120 characters or fewer.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = "Enter a valid email address.";
  if ((values.password || "").length < 12) errors.password = "Use at least 12 characters.";
  else if (values.password.length > 128) errors.password = "Password must be 128 characters or fewer.";
  if (!values.confirmPassword) errors.confirmPassword = "Confirm your password.";
  else if (values.password !== values.confirmPassword) errors.confirmPassword = "Passwords do not match.";
  if (!["founder", "investor"].includes(values.role)) errors.role = "Choose Founder or Investor.";
  if (!values.accountConsent) errors.accountConsent = "Account storage consent is required to create an account.";

  return errors;
}

export function workspacePathForRole(role) {
  return role === "founder" ? "/founder/dashboard" : role === "investor" ? "/investor/dashboard" : null;
}
