import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { request } from "../../api/client.js";
import ErrorBanner from "../../components/ErrorBanner.jsx";
import { LoadingInline } from "../../components/LoadingState.jsx";

export default function FounderInvestorNavigator() {
  const [matches, setMatches] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  async function loadMatches(isRefresh = false) {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError("");
    try {
      const result = await request("/founders/me/investor-matches");
      setMatches(result.matches);
    } catch (requestError) {
      setError(requestError.message);
      setMatches(null);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
    loadMatches();
  }, []);

  return (
    <main className="investor-page">
      <p className="eyebrow">INVESTOR NAVIGATOR</p>
      <h1>Find investors aligned with your profile</h1>
      <p className="muted">
        Matches use your startup stage, category, geography, raise size, and summary against
        investors who explicitly opted in to founder discovery. A match is not a funding promise.
      </p>
      <div className="panel-heading" style={{ marginBottom: 16 }}>
        <span className="muted">{matches?.length ?? 0} consented matches</span>
        <button className="button button-outline button-small" disabled={refreshing} onClick={() => loadMatches(true)}>
          {refreshing ? "Refreshing…" : "Refresh"}
        </button>
      </div>
      {error && (
        <section className="panel">
          <ErrorBanner message={error} />
          <p className="muted">
            Your startup must be saved and set to public, with profile discovery consent enabled,
            before eligible investor theses can be compared.
          </p>
          <Link className="button button-outline button-small" to="/founder/settings">Review privacy consent</Link>
        </section>
      )}
      {loading ? <LoadingInline /> : matches?.length ? (
        <div className="matches-list">
          {matches.map((match) => (
            <article className="match-card founder-investor-match" key={match.rank}>
              <div>
                <strong>{match.name}</strong>
                <span>{match.compatibility_score}/100 thesis fit</span>
              </div>
              {match.organization && <p>{match.organization}</p>}
              <p>
                {[...match.preferences.stages, ...match.preferences.subsectors, ...match.preferences.geographies]
                  .filter(Boolean)
                  .join(" · ") || "Investor preferences provided"}
              </p>
              <ul className="evidence-list">
                {match.reasons.map((reason) => <li key={reason}>{reason}</li>)}
              </ul>
              <small className="muted">
                Investor contact details are not shared. {match.compatibility_score}/100 indicates
                preference overlap only.
              </small>
            </article>
          ))}
        </div>
      ) : !error && (
        <section className="panel">
          <h2>No consented matches are available</h2>
          <p className="muted">
            Save a company profile, make it discoverable, and allow profile discovery in Settings.
            Investor profiles appear only when their owners have also opted in to founder discovery
            and saved preferences. There are no sample or placeholder investors.
          </p>
          <Link className="button button-outline button-small" to="/founder/profile">Review company profile</Link>
        </section>
      )}
    </main>
  );
}
