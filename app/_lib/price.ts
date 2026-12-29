// Single source of truth for the displayed price. Driven by the SAME env var the
// Razorpay order uses (RAZORPAY_AMOUNT_PAISE) so the page never disagrees with
// the actual charge. Server-only: reads process.env (not exposed to the client),
// so call these from server components and pass the label to client components
// as a prop.

export function getAmountPaise(): number {
  const n = parseInt(process.env.RAZORPAY_AMOUNT_PAISE || "9700", 10);
  return Number.isFinite(n) && n > 0 ? n : 9700;
}

/** Format paise as an INR string, e.g. 9700 -> "₹97", 100 -> "₹1", 150 -> "₹1.50". */
export function formatINR(paise: number): string {
  const rupees = paise / 100;
  const body = Number.isInteger(rupees)
    ? rupees.toLocaleString("en-IN")
    : rupees.toLocaleString("en-IN", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
  return `₹${body}`;
}

/** The price label shown across the site, e.g. "₹97". */
export function getPriceLabel(): string {
  return formatINR(getAmountPaise());
}

/**
 * The struck-through "was" price, in paise. Display only — never charged.
 * Defaults to ₹999 per the checkout spec.
 */
export function getMrpPaise(): number {
  const n = parseInt(process.env.RAZORPAY_MRP_PAISE || "99900", 10);
  return Number.isFinite(n) && n > 0 ? n : 99900;
}

/** The struck-through price label, e.g. "₹999". */
export function getMrpLabel(): string {
  return formatINR(getMrpPaise());
}

/** Whole-number discount off the struck-through price. 0 if there isn't one. */
export function getDiscountPct(): number {
  const mrp = getMrpPaise();
  return Math.max(0, Math.floor(((mrp - getAmountPaise()) / mrp) * 100));
}

/** Rupees saved against the struck-through price, or "" if there's no saving. */
export function getSavingsLabel(): string {
  const saved = getMrpPaise() - getAmountPaise();
  return saved > 0 ? formatINR(saved) : "";
}
