import { useEffect, useState } from "react";
import { jsonRequest, request } from "../api/client.js";

export default function ConsentCenter() {
  const [notice, setNotice] = useState("");
  const [consentStates, setConsentStates] = useState({});
  const allPurposes = [
    ["profile_storage", "Save my founder and startup profile"],
    ["profile_discovery", "Let investors discover my public startup profile"],
    ["model_scoring", "Generate a 12-month fundraising outlook from my profile"],
    ["document_storage", "Store my uploaded pitch decks securely"],
    ["investor_matching", "Rank startups based on my investment preferences"],
    ["company_data_storage", "Store my uploaded company documents and analysis data"],
  ];
  const role = sessionStorage.getItem("finforge.session.role");
  const purposes = allPurposes.filter(([purpose]) => role === "investor"
    ? ["investor_matching", "company_data_storage"].includes(purpose)
    : purpose !== "investor_matching");
  useEffect(() => {
    request("/consents").then((items) => {
      setConsentStates(Object.fromEntries(items.map((item) => [item.purpose, item.granted])));
    }).catch((error) => setNotice(error.message));
  }, []);
  async function update(purpose, granted) {
    try {
      if (granted) await request("/consents", jsonRequest("POST", { purpose, granted: true }));
      else await request(`/consents/${purpose}`, { method: "DELETE" });
      setConsentStates((current) => ({ ...current, [purpose]: granted }));
      setNotice(`${purpose.replaceAll("_", " ")} permission ${granted ? "enabled" : "turned off"}.`);
    } catch (error) {
      setNotice(error.message);
    }
  }
  return <section className="panel consent-panel"><div className="panel-heading"><div><p className="eyebrow">PRIVACY SETTINGS</p><h2>Control how your info is used</h2></div><span aria-hidden="true">⌁</span></div><p className="muted">Turn each option on or off whenever you want. Turning something off stops future use for that purpose.</p><div className="consent-list">{purposes.map(([purpose, label]) => <div className="consent-row" key={purpose}><span>{label}<small className="consent-status">{consentStates[purpose] === undefined ? "Status not loaded" : consentStates[purpose] ? "Enabled" : "Off"}</small></span><div><button className="button button-small" onClick={() => update(purpose, true)}>Allow</button><button className="button button-quiet" onClick={() => update(purpose, false)}>Turn off</button></div></div>)}</div>{notice && <p className="inline-notice" role="status">{notice}</p>}<small>This platform offers decision support, not legal, tax, or investment advice.</small></section>;
}
