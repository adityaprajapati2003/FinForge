

export function LoadingPage() {
  return <main className="dashboard wrap"><div className="loading-state" role="status"><span className="spinner" /> Loading your workspace…</div></main>;
}

export function LoadingInline() {
  return <div className="loading-state" role="status"><span className="spinner" /> Loading…</div>;
}
