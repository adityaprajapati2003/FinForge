

import { Link } from "react-router-dom";

export default function Action({ label, text, href }) {
  return <Link className="action-tile" to={href}><strong>{label}</strong><small>{text}</small><span aria-hidden="true">↗</span></Link>;
}
