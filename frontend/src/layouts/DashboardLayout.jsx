

export default function DashboardLayout({ eyebrow, title, intro, children }) {
  return <main className="dashboard wrap"><div className="page-heading"><p className="eyebrow">{eyebrow}</p><h1>{title}</h1><p>{intro}</p></div>{children}</main>;
}
