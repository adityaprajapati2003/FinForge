import { useEffect, useState } from "react";
import { jsonRequest, request } from "../api/client.js";
import {
  CONSENT_DISCLAIMER,
  FOUNDER_CONSENTS,
  INVESTOR_CONSENTS,
  consentStatesFromRecords,
} from "./consentSettings.js";

export default function ConsentCenter({ onConsentChange }) {
  const [notice, setNotice] = useState("");
  const [consentStates, setConsentStates] = useState({});
  const [loaded, setLoaded] = useState(false);
  const [updating, setUpdating] = useState("");
  const [loadError, setLoadError] = useState("");
  const [unrecordedPermissions, setUnrecordedPermissions] = useState(false);
  const role = sessionStorage.getItem("finforge.session.role");
  const purposeLabels = role === "investor" ? INVESTOR_CONSENTS : FOUNDER_CONSENTS;
  const rolePurposes = purposeLabels.map(([purpose]) => purpose);
  async function loadConsents() {
    setLoaded(false);
    setLoadError("");
    try {
      const items = await request("/consents");
      const current = consentStatesFromRecords(items, rolePurposes);
      setConsentStates(current);
      setUnrecordedPermissions(role === "investor" && rolePurposes.some((purpose) => !items.some((item) => item.purpose === purpose)));
      onConsentChange?.(current);
      setLoaded(true);
    } catch (error) {
      setLoadError(error.message);
    }
  }
  useEffect(() => {
    loadConsents();
  }, []);
  async function update(purpose, granted) {
    setUpdating(purpose);
    setNotice("");
    try {
      if (granted) await request("/consents", jsonRequest("POST", { purpose, granted: true }));
      else await request(`/consents/${purpose}`, { method: "DELETE" });
      const updated = { ...consentStates, [purpose]: granted };
      setConsentStates(updated);
      onConsentChange?.(updated);
      setNotice(`${purpose.replaceAll("_", " ")} permission ${granted ? "enabled" : "turned off"}.`);
    } catch (error) {
      setNotice(`Permission was not changed: ${error.message}`);
    } finally {
      setUpdating("");
    }
  }
  return (
    <section className="panel consent-panel">
      <div className="panel-heading">
        <div><p className="eyebrow">PRIVACY SETTINGS</p><h2>Control how your info is used</h2></div>
      </div>
      <p className="muted">
        These are your saved permissions. Anything you have not allowed is off. You can turn
        permissions off at any time to stop future use for that purpose.
      </p>
      {loaded && unrecordedPermissions && <p className="inline-notice" role="status">Some investor permissions have no saved choice yet. They remain off until you choose Allow.</p>}
      <div className="consent-list">
        {purposeLabels.map(([purpose, label]) => (
          <div className="consent-row" key={purpose}>
            <span>
              {label}
              <small className="consent-status">
                {loaded ? consentStates[purpose] ? "Allowed" : "Off" : loadError ? "Unavailable" : "Loading saved status…"}
              </small>
            </span>
            <div>
              <button type="button" className="button button-small" disabled={!loaded || Boolean(updating)}
                onClick={() => update(purpose, true)}>Allow</button>
              <button type="button" className="button button-quiet" disabled={!loaded || Boolean(updating)}
                onClick={() => update(purpose, false)}>Turn off</button>
            </div>
          </div>
        ))}
      </div>
      {loadError && (
        <div>
          <p className="inline-notice" role="alert">Could not load saved permissions: {loadError}</p>
          <button type="button" className="button button-outline button-small" onClick={loadConsents}>
            Retry
          </button>
        </div>
      )}
      {notice && <p className="inline-notice" role="status">{notice}</p>}
      <small>{CONSENT_DISCLAIMER}</small>
    </section>
  );
}
