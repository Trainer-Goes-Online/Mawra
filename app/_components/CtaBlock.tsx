import UrgencyTimer from "./UrgencyTimer";

const TRUST = ["500+ women transformed", "TEDx speaker", "1:1 call with Mawra"];

/** The landing page's repeating call to action: button, trust line, timer. */
export default function CtaBlock({
  label,
  trust = true,
}: {
  label: string;
  /** Off in the hero, where the proof strip already says the same thing. */
  trust?: boolean;
}) {
  return (
    <>
      <a className="cta-big" href="/checkout">
        <span>{label}</span>
        <span className="arrow">→</span>
      </a>
      {trust && (
        <ul className="lp-trust">
          {TRUST.map((t) => (
            <li key={t}>
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m5 12 5 5L20 7" />
              </svg>
              {t}
            </li>
          ))}
        </ul>
      )}
      <UrgencyTimer />
    </>
  );
}
