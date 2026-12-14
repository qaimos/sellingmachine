import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export const dynamic = "force-dynamic";

const ALLOWED = [
  "DATABASE_URL",
  "STRIPE_SECRET_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "ADMIN_PASSWORD",
  "CRON_SECRET",
  "RESEND_API_KEY",
  "EMAIL_FROM",
  "EMAIL_REPLY_TO",
  "AI_API_KEY",
  "AI_BASE_URL",
  "AI_MODEL",
  "CJ_API_KEY",
  "CJ_PAY_TYPE",
  "GOOGLE_MERCHANT_ID",
  "GOOGLE_SERVICE_ACCOUNT_EMAIL",
  "GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY",
  "ANALYTICS_TAG_ID",
  "SEED_OWNER_API_KEY",
] as const;

export async function POST(request: Request) {
  // Dev server only. The Host header is client-controlled, so it can't prove the request is local.
  if (process.env.NODE_ENV !== "development" || process.env.VERCEL) {
    return Response.json(
      { error: "This wizard writes .env.local on localhost only. On Vercel, set the same keys in the project environment." },
      { status: 403 },
    );
  }
  const form = await request.formData();
  const file = path.join(process.cwd(), ".env.local");
  let current = "";
  try {
    current = await readFile(file, "utf8");
  } catch {
    current = "";
  }
  const lines = new Map<string, string>();
  for (const line of current.split("\n")) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (match) lines.set(match[1]!, match[2] ?? "");
  }
  for (const key of ALLOWED) {
    const value = form.get(key);
    if (typeof value === "string" && value.trim()) lines.set(key, value.trim());
  }
  const body = [...lines.entries()].map(([key, value]) => `${key}=${value}`).join("\n") + "\n";
  await writeFile(file, body, { mode: 0o600 });
  return Response.json({ ok: true, restart: true });
}
