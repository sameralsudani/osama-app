import { today } from '../utils.js';

export function SectionHeading({ title, subtitle }) {
  return <div className="section-heading"><div><h3>{title}</h3><p>{subtitle}</p></div><span className="section-heading-mark" /></div>;
}

export function PageIntro({ title, description, eyebrow }) {
  return <div className="page-intro"><div><p className="eyebrow">{eyebrow}</p><h2>{title}</h2><p>{description}</p></div><div className="intro-date">{today()}</div></div>;
}
