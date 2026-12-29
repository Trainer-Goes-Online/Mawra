"use client";

import { useState, useRef, useEffect, FormEvent } from "react";
import {
  UTM_KEYS,
  ATTRIBUTION_STORAGE_KEY,
  utmQueryString,
  type Attribution,
} from "../_lib/attribution";
import { setMetaAdvancedMatching } from "../_lib/analytics";
import { trackGa4EventOnce } from "../_lib/ga4";
import { fireInitiateCheckoutOnce } from "../_lib/meta-client";
import { type Country } from "../_lib/country";
import CountrySelect from "../_components/CountrySelect";
import {
  validateField,
  normalizePhone,
  phonePlaceholder,
  phoneMaxDigits,
  type FieldName,
} from "../_lib/validation";

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayOptions) => RazorpayInstance;
  }
}

type RazorpayOptions = {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  prefill: { name: string; email: string; contact: string };
  readonly?: { name?: boolean; email?: boolean; contact?: boolean };
  notes: Record<string, string>;
  theme: { color: string };
  handler: (response: RazorpayPaymentResponse) => void;
  modal?: { ondismiss?: () => void; escape?: boolean };
};

type RazorpayPaymentResponse = {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};

type RazorpayInstance = { open: () => void };

type FormState = {
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  country_code: string;
  country_iso: string;
  town: string;
};

const initialState: FormState = {
  first_name: "",
  last_name: "",
  email: "",
  phone: "",
  country_code: "+91",
  country_iso: "IN",
  town: "",
};

const FIELD_ORDER: FieldName[] = [
  "first_name",
  "last_name",
  "email",
  "phone",
  "town",
];

// What the call covers, condensed from the landing page's "what you'll walk
// away with" section.
const INCLUDED: [string, string][] = [
  ["Your 1:1 call with Mawra", "A private diagnostic call, focused entirely on you."],
  ["Your weight loss history", "What you've tried, what worked, and why the results didn't last."],
  ["Your transformation roadmap", "What needs to change in your food, training, habits and mindset."],
  ["An honest fit check", "If the programme isn't right for you, Mawra will tell you."],
];

const PAY_METHODS: [string, string][] = [
  ["visa", "Visa"],
  ["mastercard", "Mastercard"],
  ["rupay", "RuPay"],
  ["upi", "UPI"],
  ["amex", "American Express"],
  ["netbanking", "Net Banking"],
];

type Errors = Partial<Record<FieldName, string>>;
type Touched = Partial<Record<FieldName, boolean>>;

function ErrorText({ id, children }: { id: string; children: string }) {
  return (
    <p className="field-error" id={id} role="alert">
      <svg
        viewBox="0 0 24 24"
        width="13"
        height="13"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7.5v5M12 16.2v.2" />
      </svg>
      {children}
    </p>
  );
}

export default function CheckoutClient({
  priceLabel = "₹97",
  mrpLabel = "₹999",
  discountPct = 0,
  savingsLabel = "",
}: {
  priceLabel?: string;
  mrpLabel?: string;
  discountPct?: number;
  savingsLabel?: string;
}) {
  const [form, setForm] = useState<FormState>(initialState);
  const [errors, setErrors] = useState<Errors>({});
  const [touched, setTouched] = useState<Touched>({});
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Mandatory consent checkbox (spec §2) — the pay button is blocked until it
  // is ticked, so nobody reaches Razorpay without seeing the 10-second notice.
  const [consent, setConsent] = useState(false);
  const [consentError, setConsentError] = useState(false);

  // "What's included" accordion. Mobile only: CSS keeps the list open on desktop.
  const [includedOpen, setIncludedOpen] = useState(false);

  // Hides the sticky mobile bar while the in-card pay button is on screen.
  const payBtnRef = useRef<HTMLButtonElement>(null);
  const [payBtnVisible, setPayBtnVisible] = useState(false);
  useEffect(() => {
    const el = payBtnRef.current;
    if (!el || !("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver(([entry]) =>
      setPayBtnVisible(entry.isIntersecting)
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Shown between "payment captured" and "calendar opens". This is the visual
  // promise made by the 10-second note above the pay button: the tab must stay open
  // while the signature is verified and the webhook fires.
  const [redirecting, setRedirecting] = useState(false);

  const formRef = useRef<HTMLFormElement>(null);
  // Attribution captured on the landing page (localStorage), merged with any
  // UTMs present on the current checkout URL.
  const attributionRef = useRef<Attribution>({});

  useEffect(() => {
    try {
      let stored: Attribution = {};
      try {
        stored = JSON.parse(
          localStorage.getItem(ATTRIBUTION_STORAGE_KEY) || "{}"
        );
      } catch {
        stored = {};
      }
      const params = new URLSearchParams(window.location.search);
      const merged: Attribution = { ...stored };
      for (const k of UTM_KEYS) {
        const v = params.get(k);
        if (v) merged[k] = v;
      }
      attributionRef.current = merged;
    } catch {
      /* best-effort */
    }
  }, []);

  // Warn on tab close while the post-payment redirect is in flight. Browsers
  // show their own generic wording, but the prompt itself is the safeguard the
  // spec asks for ("leaving early may stop your booking from being completed").
  useEffect(() => {
    if (!redirecting) return;
    function onBeforeUnload(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = "";
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [redirecting]);

  // Fire Manual Advanced Matching as soon as the form is filled and every field
  // passes — independent of whether the user pays. Debounced 500ms. Custom-only
  // H&W posture: this enriches PageView, it does NOT fire a conversion event.
  useEffect(() => {
    const allValid = FIELD_ORDER.every(
      (f) => !validateField(f, form[f], form.country_iso)
    );
    if (!allValid) return;

    const timer = setTimeout(() => {
      void setMetaAdvancedMatching({
        email: form.email,
        phone: `${form.country_code}${normalizePhone(form.phone)}`,
        firstName: form.first_name,
        lastName: form.last_name,
        city: form.town,
        country: form.country_iso,
      });
    }, 500);
    return () => clearTimeout(timer);
  }, [form]);

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
    // Re-check a field the user has already left, so a correction clears the
    // message the moment it becomes valid instead of waiting for another blur.
    if (FIELD_ORDER.includes(key as FieldName) && touched[key as FieldName]) {
      const msg = validateField(
        key as FieldName,
        String(value),
        form.country_iso
      );
      setErrors((e) => ({ ...e, [key]: msg || undefined }));
    }
    if (error) setError(null);
  }

  function onBlurField(field: FieldName) {
    setTouched((t) => ({ ...t, [field]: true }));
    const msg = validateField(field, form[field], form.country_iso);
    setErrors((e) => ({ ...e, [field]: msg || undefined }));
  }

  function onCountryChange(c: Country) {
    // Trim the number to the new country's maximum, so switching from a 15-digit
    // country to an 8-digit one can't leave an over-long value behind.
    const trimmed = normalizePhone(form.phone).slice(0, phoneMaxDigits(c.iso));
    setForm((prev) => ({
      ...prev,
      country_code: c.dial,
      country_iso: c.iso,
      phone: trimmed,
    }));
    // Phone rules are country-specific, so re-check against the new country.
    if (touched.phone) {
      const msg = validateField("phone", trimmed, c.iso);
      setErrors((e) => ({ ...e, phone: msg || undefined }));
    }
  }

  /** Validate everything. Returns the first invalid field, or null if clean. */
  function validateAll(): FieldName | null {
    const next: Errors = {};
    let first: FieldName | null = null;
    for (const f of FIELD_ORDER) {
      const msg = validateField(f, form[f], form.country_iso);
      if (msg) {
        next[f] = msg;
        if (!first) first = f;
      }
    }
    setErrors(next);
    setTouched(
      FIELD_ORDER.reduce<Touched>((acc, f) => ({ ...acc, [f]: true }), {})
    );
    return first;
  }

  function focusField(field: FieldName) {
    const el = document.getElementById(field);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    // Focus after the scroll settles so the browser doesn't fight the animation.
    setTimeout(() => (el as HTMLInputElement | null)?.focus(), 260);
  }

  function loadRazorpayScript(): Promise<boolean> {
    return new Promise((resolve) => {
      if (window.Razorpay) return resolve(true);
      const s = document.createElement("script");
      s.src = "https://checkout.razorpay.com/v1/checkout.js";
      s.onload = () => resolve(true);
      s.onerror = () => resolve(false);
      document.body.appendChild(s);
    });
  }

  /**
   * Post-payment hand-off to the calendar. Carries the payment id (so the
   * booking can be matched back to the payment), every UTM, and the customer's
   * name/email so Calendly prefills and nobody retypes what they just entered.
   */
  function goToBooking(paymentId: string) {
    const params = new URLSearchParams();
    params.set("p", paymentId);
    params.set("first_name", form.first_name);
    params.set("last_name", form.last_name);
    params.set("email", form.email);
    params.set("phone", `${form.country_code}${normalizePhone(form.phone)}`);
    const utmQs = utmQueryString(attributionRef.current);
    window.location.href =
      `/book-a-call?${params.toString()}` + (utmQs ? `&${utmQs}` : "");
  }

  async function onPay(e?: FormEvent) {
    if (e) e.preventDefault();
    setError(null);

    // Our own validation — the form carries noValidate so the browser never
    // shows its default "Please fill out this field" bubble.
    const firstBad = validateAll();
    if (firstBad) {
      focusField(firstBad);
      return;
    }

    // Mandatory acknowledgement gate.
    if (!consent) {
      setConsentError(true);
      document
        .getElementById("consent-box")
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    const phoneDigits = normalizePhone(form.phone);

    // Identity for the pixel/MAM cookie — also read server-side by the ic_event
    // CAPI route (via tgo_mam) for high EMQ.
    const mam = {
      email: form.email,
      phone: `${form.country_code}${phoneDigits}`,
      firstName: form.first_name,
      lastName: form.last_name,
      city: form.town,
      country: form.country_iso,
    };

    setSubmitting(true);
    try {
      // Write the MAM cookie first, then fire checkout-intent events (GA4
      // ic_event + Meta custom ic_event via CAPI), once per browser, before the
      // order is created. Validation already passed above.
      await setMetaAdvancedMatching(mam);
      trackGa4EventOnce("ic_event");
      fireInitiateCheckoutOnce();

      // 1) Server-side: create the Razorpay order. The server decides the real
      //    charge — the price shown here is advisory. It also packs the
      //    customer + attribution into order.notes for the webhook.
      const orderRes = await fetch("/api/razorpay/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customer: {
            first_name: form.first_name,
            last_name: form.last_name,
            email: form.email,
            phone: phoneDigits,
            country_code: form.country_code,
            town: form.town,
          },
          attribution: attributionRef.current,
        }),
      });
      const orderData = await orderRes.json();
      if (!orderRes.ok) throw new Error(orderData?.error || "Order failed");

      // 2) Open the Razorpay modal.
      const ok = await loadRazorpayScript();
      if (!ok || !window.Razorpay) {
        throw new Error("Could not load Razorpay. Please retry.");
      }

      const rzp = new window.Razorpay({
        key: orderData.keyId,
        amount: orderData.amount,
        currency: orderData.currency,
        name: "Mawra Ishaque",
        description: "1:1 Diagnostic Call · Personalised Consultation",
        order_id: orderData.orderId,
        prefill: {
          name: `${form.first_name} ${form.last_name}`.trim(),
          email: form.email,
          contact: `${form.country_code}${phoneDigits}`,
        },
        // Lock contact + email to what was entered on our form so Razorpay
        // can't substitute a previously-remembered contact on this device.
        readonly: { email: true, contact: true },
        notes: { town: form.town },
        theme: { color: "#DC2626" },
        handler: async (response) => {
          // Payment captured. Purchase + sales (Meta CAPI) and the Pabbly row
          // now fire from the Razorpay webhook server-to-server, so they land
          // even if the buyer never returns to this tab (UPI-away). Here we only
          // refresh MAM, fire GA4 purchase (best-effort, client-side), and hand
          // off to the calendar.
          setRedirecting(true);
          try {
            await setMetaAdvancedMatching(mam);
          } catch {
            /* non-blocking */
          }
          trackGa4EventOnce("purchase");
          goToBooking(response.razorpay_payment_id);
        },
        modal: {
          ondismiss: () => setSubmitting(false),
        },
      });
      rzp.open();
    } catch (err: unknown) {
      setSubmitting(false);
      const msg = err instanceof Error ? err.message : "Payment could not start";
      setError(msg);
    }
  }

  const payText = submitting ? (
    "Processing…"
  ) : (
    <span>
      Pay <s className="pay-strike">{mrpLabel}</s> {priceLabel} &amp; Pick My
      Slot
    </span>
  );

  const payArrow = (
    <span className="ar" aria-hidden="true">
      <svg
        viewBox="0 0 24 24"
        width="14"
        height="14"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M5 12h14M13 6l6 6-6 6" />
      </svg>
    </span>
  );

  const includedTitle = (
    <span>
      What&apos;s included in your <s>{mrpLabel}</s> {priceLabel} call
    </span>
  );

  return (
    <>
      <div className="checkout-grid">
        {/* ======================================================
            COACH → WHAT'S INCLUDED → TOTAL
            Right column on desktop, first on mobile.
            ====================================================== */}
        <aside className="col-side">
          <section className="who-card" aria-labelledby="who-name">
            <img
              className="who-photo"
              src="/assets/mawra-checkout.webp"
              width={426}
              height={774}
              alt="Mawra Maqbool Ishaque"
            />
            <div className="who-body">
              <span className="who-eyebrow">Your call is with</span>
              <h1 className="who-name" id="who-name">
                Mawra Maqbool Ishaque
              </h1>
              <p className="who-role">Transformation Coach · TEDx Speaker</p>
              <p className="who-cred">
                After losing <strong>60+ kg</strong> and keeping it off, Mawra
                has helped <strong>500+ women</strong> transform physically,
                emotionally and mentally, with support for{" "}
                <strong>PCOS</strong>, <strong>thyroid</strong> and{" "}
                <strong>insulin resistance</strong>.
              </p>
            </div>
          </section>

          <section className="inc-card">
            {/* Desktop: plain heading, list always visible.
                Mobile: accordion, collapsed so the form stays near the top. */}
            <h2 className="inc-head inc-head-static">{includedTitle}</h2>
            <h2 className="inc-head-mobile">
              <button
                type="button"
                className="inc-head"
                aria-expanded={includedOpen}
                aria-controls="inc-body"
                onClick={() => setIncludedOpen((o) => !o)}
              >
                {includedTitle}
                <svg
                  className="inc-chev"
                  viewBox="0 0 24 24"
                  width="18"
                  height="18"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </button>
            </h2>
            <div
              id="inc-body"
              className="inc-body"
              data-open={includedOpen ? "true" : "false"}
            >
              <ol className="inc-list">
                {INCLUDED.map(([title, body], i) => (
                  <li key={title}>
                    <span className="inc-num" aria-hidden="true">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <div>
                      <h3>{title}</h3>
                      <p>{body}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </section>

          <div className="total-block">
            <div className="total-card">
              <span className="total-lbl">Total</span>
              <span className="total-price">
                <s>{mrpLabel}</s>
                {discountPct > 0 && (
                  <span className="off-pill">{discountPct}% off</span>
                )}
                <span className="total-amt">{priceLabel}</span>
              </span>
            </div>
            {savingsLabel && (
              <p className="total-save">You save {savingsLabel} on this call</p>
            )}
          </div>
        </aside>

        {/* ======================================================
            YOUR DETAILS → consent → pay → trust → legal → methods
            ====================================================== */}
        <div className="col-main">
          <section className="checkout-card details-card">
            <h2 className="details-title">Your Details</h2>
            <p className="card-sub">Your booking confirmation is sent here.</p>

            <form
              ref={formRef}
              className="checkout-form"
              onSubmit={onPay}
              noValidate
            >
              <div className="form-grid">
                <div className="field" data-invalid={errors.first_name ? "true" : "false"}>
                  <label htmlFor="first_name">
                    First Name <span className="req">*</span>
                  </label>
                  <input
                    id="first_name"
                    name="first_name"
                    type="text"
                    placeholder="Priya"
                    autoComplete="given-name"
                    maxLength={50}
                    aria-invalid={errors.first_name ? true : undefined}
                    aria-describedby={errors.first_name ? "err-first_name" : undefined}
                    value={form.first_name}
                    onChange={(e) => update("first_name", e.target.value)}
                    onBlur={() => onBlurField("first_name")}
                  />
                  {errors.first_name && (
                    <ErrorText id="err-first_name">{errors.first_name}</ErrorText>
                  )}
                </div>

                <div className="field" data-invalid={errors.last_name ? "true" : "false"}>
                  <label htmlFor="last_name">
                    Last Name <span className="req">*</span>
                  </label>
                  <input
                    id="last_name"
                    name="last_name"
                    type="text"
                    placeholder="Sharma"
                    autoComplete="family-name"
                    maxLength={50}
                    aria-invalid={errors.last_name ? true : undefined}
                    aria-describedby={errors.last_name ? "err-last_name" : undefined}
                    value={form.last_name}
                    onChange={(e) => update("last_name", e.target.value)}
                    onBlur={() => onBlurField("last_name")}
                  />
                  {errors.last_name && (
                    <ErrorText id="err-last_name">{errors.last_name}</ErrorText>
                  )}
                </div>

                <div className="field field-full" data-invalid={errors.email ? "true" : "false"}>
                  <label htmlFor="email">
                    <span>
                      Email Address <span className="req">*</span>
                    </span>
                    <span className="field-hint">Call link comes here</span>
                  </label>
                  <input
                    id="email"
                    name="email"
                    type="email"
                    inputMode="email"
                    placeholder="priya@example.com"
                    autoComplete="email"
                    maxLength={254}
                    aria-invalid={errors.email ? true : undefined}
                    aria-describedby={errors.email ? "err-email" : undefined}
                    value={form.email}
                    onChange={(e) => update("email", e.target.value)}
                    onBlur={() => onBlurField("email")}
                  />
                  {errors.email && <ErrorText id="err-email">{errors.email}</ErrorText>}
                </div>

                <div className="field field-full" data-invalid={errors.phone ? "true" : "false"}>
                  <label htmlFor="phone">
                    <span>
                      Phone Number <span className="req">*</span>
                    </span>
                    <span className="field-hint">For WhatsApp reminders</span>
                  </label>
                  <div className="phone-group">
                    <CountrySelect
                      value={form.country_iso}
                      onChange={onCountryChange}
                      disabled={submitting}
                    />
                    <input
                      id="phone"
                      name="phone"
                      type="tel"
                      inputMode="numeric"
                      placeholder={phonePlaceholder(form.country_iso)}
                      autoComplete="tel-national"
                      aria-invalid={errors.phone ? true : undefined}
                      aria-describedby={errors.phone ? "err-phone" : undefined}
                      value={form.phone}
                      onChange={(e) => {
                        // Digits only, capped at what the country allows — the
                        // field simply cannot hold "asdad".
                        const digits = e.target.value
                          .replace(/[^0-9]/g, "")
                          .slice(0, phoneMaxDigits(form.country_iso));
                        update("phone", digits);
                      }}
                      onBlur={() => onBlurField("phone")}
                    />
                  </div>
                  {errors.phone && <ErrorText id="err-phone">{errors.phone}</ErrorText>}
                </div>

                <div className="field field-full" data-invalid={errors.town ? "true" : "false"}>
                  <label htmlFor="town">
                    Town / City <span className="req">*</span>
                  </label>
                  <input
                    id="town"
                    name="town"
                    type="text"
                    placeholder="Mumbai"
                    autoComplete="address-level2"
                    maxLength={60}
                    aria-invalid={errors.town ? true : undefined}
                    aria-describedby={errors.town ? "err-town" : undefined}
                    value={form.town}
                    onChange={(e) => update("town", e.target.value)}
                    onBlur={() => onBlurField("town")}
                  />
                  {errors.town && <ErrorText id="err-town">{errors.town}</ErrorText>}
                </div>
              </div>

              <div
                id="consent-box"
                className="consent-box"
                data-error={consentError && !consent ? "true" : "false"}
              >
                <label className="consent-label">
                  <input
                    type="checkbox"
                    checked={consent}
                    onChange={(e) => {
                      setConsent(e.target.checked);
                      if (e.target.checked) setConsentError(false);
                    }}
                    aria-describedby={
                      consentError && !consent ? "consent-error" : undefined
                    }
                  />
                  <span>
                    I understand that after payment, I&apos;ll wait up to{" "}
                    <strong>10 seconds</strong> for the booking page to open,
                    then select my preferred date and time to book my call.
                  </span>
                </label>
                {consentError && !consent && (
                  <p id="consent-error" className="consent-error" role="alert">
                    Please tick this box to continue.
                  </p>
                )}
              </div>

              {error && (
                <div className="checkout-error" role="alert">
                  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="9" />
                    <path d="M12 7.5v5M12 16.2v.2" />
                  </svg>
                  <span>{error}</span>
                </div>
              )}

              <p className="stay-note">
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="9" />
                  <path d="M12 7v5l3 2" />
                </svg>
                <span>
                  After paying, stay on this page. Your calendar opens within 10
                  seconds.
                </span>
              </p>

              <button
                ref={payBtnRef}
                type="submit"
                className="pay-btn"
                disabled={submitting}
              >
                {payText}
                {!submitting && payArrow}
              </button>
            </form>

            <ul className="pay-trust">
              <li>
                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="4" y="10" width="16" height="11" rx="2" />
                  <path d="M8 10V7a4 4 0 0 1 8 0v3" />
                </svg>
                Secure Razorpay checkout
              </li>
              <li>
                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="3" y="5" width="18" height="14" rx="2" />
                  <path d="M3 10h18" />
                </svg>
                UPI, cards, netbanking
              </li>
              <li>
                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m5 12 5 5L20 7" />
                </svg>
                One-time booking fee
              </li>
            </ul>

            <p className="checkout-finetext">
              By completing this booking you agree to our{" "}
              <a href="/terms" className="finetext-link">Terms</a>,{" "}
              <a href="/privacy" className="finetext-link">Privacy Policy</a> &amp;{" "}
              <a href="/refund" className="finetext-link">Refund Policy</a>. We
              never share your details. Your call slot is confirmed only after
              payment.
            </p>

            <div className="pay-methods">
              <span className="pay-methods-label">100% secure and safe payments</span>
              <ul className="pay-methods-list" aria-label="Accepted payment methods">
                {PAY_METHODS.map(([file, alt]) => (
                  <li className="pm" key={file}>
                    <img src={`/assets/payment/${file}.svg`} alt={alt} loading="lazy" />
                  </li>
                ))}
              </ul>
            </div>
          </section>
        </div>
      </div>

      {/* Sticky mobile pay bar. Steps aside while the in-card button is on
          screen so there are never two identical buttons in view. */}
      <div className="pay-bar" data-hidden={payBtnVisible ? "true" : "false"}>
        <button
          type="button"
          className="pay-btn"
          onClick={() => onPay()}
          disabled={submitting}
        >
          {payText}
          {!submitting && payArrow}
        </button>
      </div>

      {/* Full-screen hold while the signature is verified and the webhook
          fires. Makes the 10-second promise visible so nobody closes the tab. */}
      {redirecting && (
        <div className="redirect-overlay" role="status" aria-live="polite">
          <div className="redirect-card">
            <span className="redirect-spinner" aria-hidden="true" />
            <h3>Payment received</h3>
            <p>
              Taking you to the calendar now. Please don&apos;t close or refresh
              this tab — this can take up to 10 seconds.
            </p>
          </div>
        </div>
      )}
    </>
  );
}
