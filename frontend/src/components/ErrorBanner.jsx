

export default function ErrorBanner({ message }) {
  return <div className="error-banner" role="alert"><strong>Heads up:</strong><span>{message}</span></div>;
}
