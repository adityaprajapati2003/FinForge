export const TRANSLATIONS = {
  en: {
    "nav.dashboard": "Dashboard",
    "nav.profile": "Profile",
    "nav.agents": "AI Agents",
    "nav.discover": "Discover Startups",
    "nav.portfolio": "Portfolio",
    "nav.documents": "Documents",
    "nav.support": "Support",
    "nav.settings": "Settings",
    "search.placeholder": "Search startups, founders, or keywords...",
    "promo.title": "Find & invest in high-potential startups.",
    "promo.body": "Use consented startup profiles and your investment thesis to explore compatible opportunities.",
    "promo.cta": "Explore Deals",
    "settings.title": "Settings",
    "settings.subtitle": "Manage your account, security, notifications, and platform preferences.",
    "settings.save": "Save Changes",
    "settings.discard": "Discard Changes",
    "common.unavailable": "Unavailable",
  },
  hi: {
    "nav.dashboard": "डैशबोर्ड",
    "nav.profile": "प्रोफ़ाइल",
    "nav.agents": "AI एजेंट्स",
    "nav.discover": "स्टार्टअप खोजें",
    "nav.portfolio": "पोर्टफोलियो",
    "nav.documents": "दस्तावेज़",
    "nav.support": "सहायता",
    "nav.settings": "सेटिंग्स",
    "search.placeholder": "स्टार्टअप, संस्थापक या कीवर्ड खोजें...",
    "promo.title": "उच्च क्षमता वाले स्टार्टअप खोजें और निवेश करें।",
    "promo.body": "उपयुक्त अवसरों का पता लगाने के लिए सहमति प्राप्त स्टार्टअप प्रोफ़ाइल और अपनी निवेश थीसिस का उपयोग करें।",
    "promo.cta": "डील्स देखें",
    "settings.title": "सेटिंग्स",
    "settings.subtitle": "अपना खाता, सुरक्षा, सूचनाएं और प्लेटफ़ॉर्म प्राथमिकताएं प्रबंधित करें।",
    "settings.save": "परिवर्तन सहेजें",
    "settings.discard": "रद्द करें",
    "common.unavailable": "अनुपलब्ध",
  },
};

export function resolveLangCode(language) {
  const raw = (language || "English").toLowerCase();
  if (raw.includes("hindi") || raw === "hi" || raw.includes("हिन्दी")) return "hi";
  return "en";
}

export function t(key, language) {
  const code = resolveLangCode(language);
  return TRANSLATIONS[code]?.[key] || TRANSLATIONS.en[key] || key;
}

export function formatMoney(inrValue, currencyPref = "INR", fxData = null) {
  if (inrValue == null) return "Unavailable";
  const amount = Number(inrValue);
  if (!Number.isFinite(amount)) return "Unavailable";
  const target = (currencyPref || "INR").toUpperCase().startsWith("USD") ? "USD" : "INR";
  if (target === "USD" && fxData?.available && fxData?.rates?.USD) {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: 0,
    }).format(amount * Number(fxData.rates.USD));
  }
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);
}
