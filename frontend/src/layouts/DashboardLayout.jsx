

export default function DashboardLayout({ eyebrow, title, intro, children, className = "" }) {
  return <main className={`dashboard wrap ${className}`.trim()}><div className="page-heading"><p className="eyebrow">{eyebrow}</p><h1>{title}</h1><p>{intro}</p></div>{children}</main>;
}
