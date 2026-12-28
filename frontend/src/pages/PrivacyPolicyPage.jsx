import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

export function PrivacyPolicyPage() {
  const { isAuthenticated } = useAuth();
  const effectiveDate = '[Effective Date — e.g., January 1, 2027]';
  const contactEmail = '[Support Email — e.g., privacy@yourdomain.com]';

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
              <div className="brand-subtitle">Legal &amp; Privacy</div>
            </div>
          </div>
          <Link to={isAuthenticated ? '/' : '/login'} className="btn-secondary">
            {isAuthenticated ? '← Back to Dashboard' : '← Back to Sign in'}
          </Link>
        </header>

        <main className="card legal-card" aria-labelledby="privacy-heading">
          <div>
            <p className="meta-label">Last updated: {effectiveDate}</p>
            <h1 id="privacy-heading" className="legal-title">
              Privacy Policy
            </h1>
            <p className="card-description">
              This Privacy Policy describes how <strong>MyFinance by Ruhama</strong>{' '}
              (&ldquo;MyFinance&rdquo;, &ldquo;we&rdquo;, &ldquo;us&rdquo;) handles
              your information when you use our personal finance tracking web
              application and future mobile releases.
            </p>
          </div>

          <section className="legal-section">
            <h2>1. Personal Information We Collect</h2>
            <p>When you create an account, we collect:</p>
            <ul>
              <li>Your display name.</li>
              <li>Your email address (used for sign-in and password recovery).</li>
              <li>Your preferred currency (default: ETB) and timezone (default: Africa/Addis_Ababa).</li>
              <li>Authentication session metadata necessary to keep you signed in securely.</li>
            </ul>
          </section>

          <section className="legal-section">
            <h2>2. Financial Information You Enter</h2>
            <p>
              MyFinance is a <strong>manual tracking tool</strong>. We do not connect to
              your bank accounts or ask for bank passwords, PINs, OTPs, or card numbers.
              Information you choose to enter may include:
            </p>
            <ul>
              <li>Account names, types, opening balances, and masked account references (last 4 characters only).</li>
              <li>Bank names and optional branch or description notes.</li>
              <li>Income, expense, transfer, savings goal, and lending/borrowing entries.</li>
              <li>Categories, descriptions, dates, and optional transaction reference numbers.</li>
            </ul>
          </section>

          <section className="legal-section">
            <h2>3. How Passwords Are Protected</h2>
            <p>
              Passwords are never stored in plaintext. We hash passwords using{' '}
              <strong>bcrypt</strong> (salted adaptive hashing). Password reset
              verification codes and reset tokens are stored only as cryptographic
              hashes with short expiration times and limited attempts.
            </p>
          </section>

          <section className="legal-section">
            <h2>4. How Financial Data Is Stored</h2>
            <p>
              Your records are stored in a PostgreSQL database using strict decimal
              numeric fields. Active session authentication uses signed HTTP-only
              cookies, and the Progressive Web App service worker is configured{' '}
              <strong>not</strong> to cache private API responses or financial data.
            </p>
          </section>

          <section className="legal-section">
            <h2>5. How Information Is Used</h2>
            <p>We use your information solely to provide the service, including:</p>
            <ul>
              <li>Authenticating your account and protecting access to your ledger.</li>
              <li>Calculating account balances, savings progress, loans, and monthly comparisons.</li>
              <li>Sending password recovery verification codes when requested.</li>
              <li>Maintaining reliability, preventing abuse, and troubleshooting errors.</li>
            </ul>
          </section>

          <section className="legal-section">
            <h2>6. Sharing With Third Parties</h2>
            <p>
              We do <strong>not</strong> sell, rent, or trade your personal or financial
              data to third parties or advertisers. Information may only be processed by
              essential infrastructure providers needed to run MyFinance (such as
              database hosting or SMTP email delivery for password resets), or disclosed
              if required by applicable law.
            </p>
          </section>

          <section className="legal-section">
            <h2>7. Data Retention and Deletion</h2>
            <p>
              Your financial records remain stored while your account is active so your
              history and reports stay accurate. You can archive accounts with existing
              transaction history to hide them from active totals while preserving past
              records, or permanently delete unused accounts with no financial history.
            </p>
            <p>
              To request full account and data deletion before automated self-service
              account deletion is enabled, contact us using the contact details below.
            </p>
          </section>

          <section className="legal-section">
            <h2>8. Your Privacy Rights</h2>
            <p>Subject to applicable law, you may have the right to:</p>
            <ul>
              <li>Access and review the personal and financial information you entered.</li>
              <li>Correct inaccurate account or transaction entries.</li>
              <li>Request deletion of your account and associated records.</li>
              <li>Ask questions about how your data is processed and protected.</li>
            </ul>
          </section>

          <section className="legal-section">
            <h2>9. Contact Information</h2>
            <p>
              If you have privacy questions or data requests regarding{' '}
              <strong>MyFinance by Ruhama</strong>, please contact:
            </p>
            <ul>
              <li>Developer / Brand: <strong>Ruhama</strong></li>
              <li>GitHub: <code>ruhama48</code></li>
              <li>Email: <strong>{contactEmail}</strong></li>
              <li>Legal Entity / Address: <strong>[To be added before public launch]</strong></li>
            </ul>
          </section>

          <footer className="legal-card-footer">
            <Link to="/terms" className="text-link">
              Read Terms of Service →
            </Link>
            <span className="tx-desc">MyFinance by Ruhama</span>
          </footer>
        </main>
      </div>
    </div>
  );
}
