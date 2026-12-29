import type { Metadata } from "next";
import LegalShell from "../_components/LegalShell";
import { getPriceLabel } from "../_lib/price";

export const metadata: Metadata = {
  title: "Terms of Service · Coach Mawra",
  description:
    "The terms that apply when you book a 1:1 diagnostic call or use services from Coach Mawra.",
};

export default function TermsPage() {
  const price = getPriceLabel();

  return (
    <LegalShell title="Terms of Service" updated="December 2026" current="terms">
      <p className="legal-intro">
        These terms set out the agreement between you and Coach Mawra
        (&ldquo;we,&rdquo; &ldquo;us,&rdquo; &ldquo;our&rdquo;) when you use this
        website or book a 1:1 diagnostic call. By using the site you agree to them.
      </p>

      <section className="legal-section">
        <h2><span className="legal-num">01</span> The 1:1 diagnostic call</h2>
        <p>
          The 1:1 diagnostic call is a paid conversation to understand your
          situation and whether Mawra&apos;s coaching is the right fit. A one-time
          booking fee of {price} is payable through Razorpay when you book, and
          your slot is confirmed only after payment.
        </p>
        <p>
          The fee covers the call only. It is not a payment for the Identity
          Transformation Programme, and it creates no obligation on either side
          to continue beyond the call. Rescheduling, cancellations and refunds
          are covered by our <a href="/refund">Refund Policy</a>.
        </p>
      </section>

      <section className="legal-section">
        <h2><span className="legal-num">02</span> Not medical advice</h2>
        <p>
          Coach Mawra provides coaching and educational guidance — not medical care,
          diagnosis or treatment. Always consult a qualified healthcare professional
          before changing your diet, exercise or lifestyle, especially if you have a
          medical condition such as PCOS, thyroid issues or insulin resistance.
        </p>
      </section>

      <section className="legal-section">
        <h2><span className="legal-num">03</span> No guaranteed results</h2>
        <p>
          Results vary from person to person based on individual factors such as
          consistency, medical history and lifestyle. Any results or testimonials
          shown are not a promise or guarantee of the outcome you will achieve.
        </p>
      </section>

      <section className="legal-section">
        <h2><span className="legal-num">04</span> Your responsibilities</h2>
        <ul>
          <li>Provide accurate details when booking your call.</li>
          <li>Show up on time, or reschedule using the link in your confirmation.</li>
          <li>Treat Mawra and the team with respect during all interactions.</li>
        </ul>
      </section>

      <section className="legal-section">
        <h2><span className="legal-num">05</span> Intellectual property</h2>
        <p>
          All content on this website — text, images, videos and frameworks —
          belongs to Coach Mawra and may not be copied or reused without permission.
        </p>
      </section>

      <section className="legal-section">
        <h2><span className="legal-num">06</span> Contact</h2>
        <p>
          Questions about these terms? Email us at{" "}
          <a href="mailto:hello@coachmawra.com">hello@coachmawra.com</a>.
        </p>
      </section>
    </LegalShell>
  );
}
