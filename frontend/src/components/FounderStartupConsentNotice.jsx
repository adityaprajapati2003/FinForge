import { Link } from "react-router-dom";

export default function FounderStartupConsentNotice({ purpose }) {
  const isStorage = purpose === "profile_storage";
  const heading = isStorage
    ? "Profile storage permission is required"
    : "Investor discovery permission is required";

  return (
    <section className="investor-locked-card" role="alert" aria-labelledby="startup-consent-heading">
      <h2 id="startup-consent-heading">{heading}</h2>
      {isStorage ? (
        <p>
          Saving this startup requires the separate “Save my founder and startup profile”
          permission. The investor-discovery checkbox only controls sharing; it does not grant
          storage permission.
        </p>
      ) : (
        <p>
          Your draft is ready to save privately. To publish it for investor discovery, enable the
          separate “Let investors discover my public startup profile” permission.
        </p>
      )}
      <Link className="button button-outline button-small" to="/founder/settings">
        Open Settings → Privacy Settings
      </Link>
      <p className="investor-data-disclaimer">
        Your filled startup draft is preserved while you visit Settings. No permission is changed
        automatically.
      </p>
    </section>
  );
}
