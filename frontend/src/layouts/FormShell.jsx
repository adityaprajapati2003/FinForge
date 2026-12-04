

export default function FormShell({ eyebrow, title, description, children }) {
  return <main className="form-page"><div className="form-card"><p className="eyebrow">{eyebrow}</p><h1>{title}</h1><p className="muted">{description}</p>{children}</div></main>;
}
