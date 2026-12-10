import FounderIcon from "../../components/FounderIcons.jsx";

export function InvestorHeading({ eyebrow, title, description, accent }) {
  return <header className="ff-investor-heading"><div><p className="ff-investor-eyebrow">{eyebrow}</p><h1>{title}{accent && <> <em>{accent}</em></>}</h1><p>{description}</p></div><div className="ff-investor-heading-art" aria-hidden="true"><span/><span/><span/><span/><span/></div></header>;
}

export function InvestorCard({ title, icon = "layers", action, className = "", children }) {
  return <section className={`ff-investor-card ${className}`}><div className="ff-investor-card-heading"><h2><FounderIcon name={icon} size={22}/>{title}</h2>{action}</div>{children}</section>;
}

export function InvestorMetric({ icon, value, label, detail }) {
  return <article className="ff-investor-metric"><span><FounderIcon name={icon} size={25}/></span><div><strong>{value}</strong><small>{label}</small>{detail && <em>{detail}</em>}</div></article>;
}

export function InvestorEmpty({ children, action }) {
  return <div className="ff-investor-empty"><span><FounderIcon name="info" size={19}/></span><p>{children}</p>{action}</div>;
}

export function InvestorTabs({ items, active, onChange, label = "Sections" }) {
  return <nav className="ff-investor-tabs" aria-label={label}>{items.map((item) => <button key={item} type="button" className={active === item ? "is-active" : ""} onClick={() => onChange(item)}>{item}</button>)}</nav>;
}
