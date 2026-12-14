import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

const KEYS = [
  "DATABASE_URL",
  "STRIPE_SECRET_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "ADMIN_PASSWORD",
  "CRON_SECRET",
  "RESEND_API_KEY",
  "EMAIL_FROM",
  "AI_API_KEY",
  "CJ_API_KEY",
  "GOOGLE_MERCHANT_ID",
  "GOOGLE_SERVICE_ACCOUNT_EMAIL",
];

export default function SetupPage() {
  // Local first-run wizard only. In production it would tell anyone which services the store uses.
  if (process.env.NODE_ENV !== "development" || process.env.VERCEL) notFound();
  return (
    <main className="wrap" style={{ padding: "32px 0 64px", maxWidth: 720 }}>
      <p className="kicker">First run</p>
      <h1>Connect the services you already pay for</h1>
      <p>SellingMachine has no monthly plan. You still need your own Postgres URL, and Stripe if you want to take payment. Leave a box blank to keep the current value. On localhost this writes <code>.env.local</code>. Restart the server after saving. On Vercel, set the same names in the project environment — this form will not store secrets there.</p>
      <ul>
        {KEYS.map((key) => (
          <li key={key}>{key}: {process.env[key] ? "set" : "missing"}</li>
        ))}
      </ul>
      <form className="stack" action="/api/setup" method="post">
        {KEYS.map((key) => (
          <label key={key}>
            {key}
            <input name={key} type={key.includes("PASSWORD") || key.includes("SECRET") || key.includes("KEY") ? "password" : "text"} autoComplete="off" placeholder={process.env[key] ? "Already set" : ""} />
          </label>
        ))}
        <button className="btn" type="submit">Save on this machine</button>
      </form>
    </main>
  );
}
