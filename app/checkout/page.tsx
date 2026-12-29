import type { Metadata } from "next";
import CheckoutClient from "./CheckoutClient";
import {
  getPriceLabel,
  getMrpLabel,
  getDiscountPct,
  getSavingsLabel,
} from "../_lib/price";
import { BRAND_NAME, WHATSAPP_NUMBER, whatsappUrl } from "../_lib/contact";

export function generateMetadata(): Metadata {
  const price = getPriceLabel();
  return {
    title: `Complete Your Booking · ${price} · 1:1 Diagnostic Call with Mawra Ishaque`,
    description:
      "Book your 1:1 diagnostic call with Mawra Ishaque. Personalised diagnosis, an honest fit check, and your transformation roadmap.",
  };
}

const SUPPORT_EMAIL = "hello@coachmawra.com";

export default function CheckoutPage() {
  const price = getPriceLabel();
  const mrp = getMrpLabel();
  const discountPct = getDiscountPct();

  return (
    <>
      <link rel="stylesheet" href="/checkout.css?v=8" />

      <div className="offer-strip">
        <span>
          1:1 Diagnostic Call<span className="opt"> with Mawra</span>
        </span>
        <span className="offer-price">
          <s>{mrp}</s>
          <b>{price}</b>
          {discountPct > 0 && <span className="off-pill">{discountPct}% off</span>}
        </span>
      </div>

      <main className="checkout-page">
        <div className="checkout-wrap">
          <ol className="co-steps" aria-label="Booking steps">
            <li aria-current="step">
              <span className="n">1</span>Confirm your call
            </li>
            <li>
              <span className="n">2</span>Pick your time
            </li>
            <li>
              <span className="n">3</span>Call booked
            </li>
          </ol>

          <CheckoutClient
            priceLabel={price}
            mrpLabel={mrp}
            discountPct={discountPct}
            savingsLabel={getSavingsLabel()}
          />

          <p className="co-back">
            <a href="/">Back to the page</a>
          </p>
        </div>
      </main>

      <footer className="co-footer">
        <p className="cf-name">{BRAND_NAME}</p>
        <p className="cf-contact">
          <a href={whatsappUrl("Hi! I have a question about booking my call.")}>
            WhatsApp +{WHATSAPP_NUMBER}
          </a>
          <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>
        </p>
        <nav className="cf-links" aria-label="Legal">
          <a href="/privacy">Privacy Policy</a>
          <a href="/terms">Terms &amp; Conditions</a>
          <a href="/refund">Refund Policy</a>
        </nav>
        <p className="cf-small">
          Coaching is for educational purposes and is not medical advice.
          Individual results vary.
        </p>
        <p className="cf-small">© 2026 {BRAND_NAME}. All rights reserved.</p>
      </footer>
    </>
  );
}
