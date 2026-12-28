import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

export function TermsOfServicePage() {
  const { isAuthenticated } = useAuth();
  const effectiveDate = '[Effective Date — e.g., January 1, 2027]';
  const contactEmail = '[Support Email — e.g., support@yourdomain.com]';

  return (
    <div className="legal-page">
      <div className="legal-container">
        <header className="legal-header">
          <div className="legal-brand">
            <div className="brand-mark" aria-hidden="true">
              MF
            </div>
            <div>
              <div className="brand-name">MyFinance by Ruhama</div>
              <div className="brand-subtitle">Legal &amp; Terms</div>
            </div>
          </div>
          <Link to={isAuthenticated ? '/' : '/login'} className="btn-secondary">
            {isAuthenticated ? '← Back to Dashboard' : '← Back to Sign in'}
          </Link>
        </header>

        <main className="card legal-card" aria-labelledby="terms-heading">
          <div>
            <p className="meta-label">Last updated: {effectiveDate}</p>
            <h1 id="terms-heading" className="legal-title">
              Terms of Service
            </h1>
            <p className="card-description">
              By accessing or using <strong>MyFinance by Ruhama</strong>, you agree to
              these Terms of Service. Please read them carefully.
            </p>
          </div>

          <section className="legal-section legal-notice">
            <h2>Important Notice: Not a Bank or Financial Institution</h2>
            <p>
              <strong>MyFinance is a personal financial tracking tool only.</strong> It
              is not a bank, payment processor, lender, licensed financial advisor, or
              tax authority. MyFinance does not hold money, execute real-world bank
              transfers, or provide regulated financial, investment, or legal advice.
            </p>
          </section>

          <section className="legal-section">
            <h2>1. Account Responsibilities</h2>
            <p>
              You are responsible for maintaining the confidentiality of your login
              credentials and for all activity performed under your account. Never enter
              real banking passwords, PINs, OTPs, or full card numbers into notes or
              account fields.
            </p>
          </section>

          <section className="legal-section">
            <h2>2. Accurate Financial Record Keeping</h2>
            <p>
              Balances, savings progress, loans, and reports depend entirely on the
              information you manually enter. You are responsible for verifying entries
              against your official bank statements, receipts, and personal records.
            </p>
          </section>

          <section className="legal-section">
            <h2>3. Acceptable Use</h2>
            <p>You agree not to:</p>
            <ul>
              <li>Attempt unauthorized access to other users&rsquo; accounts or data.</li>
              <li>Use MyFinance for unlawful, fraudulent, or abusive activities.</li>
              <li>Disrupt, overload, or reverse-engineer the service or its APIs.</li>
              <li>Store sensitive payment credentials such as PINs, CVVs, or OTP codes.</li>
            </ul>
          </section>

          <section className="legal-section">
            <h2>4. Service Availability</h2>
            <p>
              We aim to keep MyFinance available and reliable, but uninterrupted access
              is not guaranteed. Maintenance, updates, hosting outages, or network
              issues may temporarily interrupt availability.
            </p>
          </section>

          <section className="legal-section">
            <h2>5. Data and Account Security</h2>
            <p>
              We apply reasonable technical safeguards to protect your data, including
              hashed passwords, signed sessions, and strict user ownership checks.
              However, no internet-connected system can guarantee absolute security. You
              should use a strong, unique password and sign out on shared devices.
            </p>
          </section>

          <section className="legal-section">
            <h2>6. Limitations of Financial Calculations and Reports</h2>
            <p>
              Calculations, summaries, insights, and month-over-month comparisons are
              provided for personal informational convenience only &ldquo;as is&rdquo;
              without warranty of completeness or accuracy for accounting, tax, audit,
              or legal purposes.
            </p>
          </section>

          <section className="legal-section">
            <h2>7. Account Termination</h2>
            <p>
              You may stop using MyFinance at any time and request account deletion via
              our support contact. We reserve the right to suspend or terminate accounts
              that violate these Terms or threaten the security of other users.
            </p>
          </section>

          <section className="legal-section">
            <h2>8. Changes to These Terms</h2>
            <p>
              We may update these Terms from time to time as MyFinance evolves. Updated
              terms will be posted on this page with a revised effective date. Continued
              use after changes take effect indicates acceptance of the updated Terms.
            </p>
          </section>

          <section className="legal-section">
            <h2>9. Contact</h2>
            <p>
              Questions about these Terms can be sent to{' '}
              <strong>Ruhama</strong> (GitHub: <code>ruhama48</code>) at{' '}
              <strong>{contactEmail}</strong>.
            </p>
            <p className="tx-desc">
              Legal Entity / Registered Address: [To be added before public launch]
            </p>
          </section>

          <footer className="legal-card-footer">
            <Link to="/privacy" className="text-link">
              Read Privacy Policy →
            </Link>
            <span className="tx-desc">MyFinance by Ruhama</span>
          </footer>
        </main>
      </div>
    </div>
  );
}
