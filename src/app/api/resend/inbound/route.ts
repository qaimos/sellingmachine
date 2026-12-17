import { Resend } from "resend";
import { bareAddress, ownerBcc, ownerCopyAddress } from "@/lib/email/owner-copy";

/**
 * Resend "email.received" webhook -> forwards every email received at
 * *@weeklyhomesupply.com (e.g. sellingmachine@) to the owner's Gmail.
 *
 * - Verifies the Svix/Standard Webhooks signature (RESEND_INBOUND_WEBHOOK_SECRET).
 * - Only forwards mail addressed to @weeklyhomesupply.com.
 * - Keeps the original subject, body and attachments; Reply-To = original sender.
 * - Idempotent: Idempotency-Key "sm-fwd-<email_id>" on the forward send.
 * - Never forwards a message that came from the forward target (loop guard).
 *
 * Env: RESEND_API_KEY (needs full access to read received emails),
 *      RESEND_INBOUND_WEBHOOK_SECRET, optional SELLINGMACHINE_FORWARD_FROM,
 *      OWNER_BCC_EMAIL (or SELLINGMACHINE_FORWARD_TO): where forwarded mail goes.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const FORWARD_DOMAIN = "weeklyhomesupply.com";
const API = "https://api.resend.com";

type ReceivedEmail = {
  id: string;
  to: string[];
  from: string;
  subject: string;
  cc: string[] | null;
  bcc: string[] | null;
  reply_to: string[] | null;
  received_for?: string[] | null;
  html: string | null;
  text: string | null;
  headers: Record<string, string> | null;
  attachments?: { id: string; filename: string | null; content_type: string; content_id: string | null }[];
};

function apiKey(): string {
  return process.env.RESEND_INBOUND_API_KEY || process.env.RESEND_API_KEY || "";
}

async function resendFetch(path: string, init: RequestInit = {}) {
  const res = await fetch(API + path, {
    ...init,
    headers: { Authorization: "Bearer " + apiKey(), "Content-Type": "application/json", ...(init.headers || {}) },
  });
  let body: unknown = null;
  try { body = await res.json(); } catch { /* ignore */ }
  return { ok: res.ok, status: res.status, body: body as Record<string, unknown> | null };
}

function recipientsOf(d: Record<string, unknown>, email?: ReceivedEmail): string[] {
  const all: string[] = [];
  for (const k of ["to", "cc", "bcc", "received_for"]) {
    const v = d[k];
    if (Array.isArray(v)) all.push(...v.map((x) => bareAddress(String(x))));
  }
  if (email) {
    for (const v of [email.to, email.cc, email.bcc, email.received_for]) {
      if (Array.isArray(v)) all.push(...v.map((x) => bareAddress(String(x))));
    }
  }
  return all;
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
}

export async function GET() {
  return Response.json({ ok: true, service: "sellingmachine-inbound-forwarder" });
}

export async function POST(request: Request) {
  const secret = process.env.RESEND_INBOUND_WEBHOOK_SECRET;
  if (!secret || !apiKey()) {
    console.error("inbound forwarder not configured");
    return Response.json({ error: "not configured" }, { status: 500 });
  }
  const raw = await request.text();
  let event: { type?: string; data?: Record<string, unknown> };
  try {
    // Resend's own verifier wraps standardwebhooks (a transitive dependency).
    event = new Resend(apiKey()).webhooks.verify({
      payload: raw,
      headers: {
        id: request.headers.get("svix-id") || request.headers.get("webhook-id") || "",
        timestamp: request.headers.get("svix-timestamp") || request.headers.get("webhook-timestamp") || "",
        signature: request.headers.get("svix-signature") || request.headers.get("webhook-signature") || "",
      },
      webhookSecret: secret,
    }) as unknown as typeof event;
  } catch {
    return Response.json({ error: "invalid signature" }, { status: 400 });
  }

  if (event?.type !== "email.received") {
    return Response.json({ skipped: "event type" });
  }
  const d = event.data || {};
  const emailId = String(d.email_id || "");
  if (!emailId) return Response.json({ skipped: "missing email id" });

  const forwardTo = ownerCopyAddress();
  if (!forwardTo) {
    console.error("inbound forwarder has no forward target (set OWNER_BCC_EMAIL or SELLINGMACHINE_FORWARD_TO)");
    return Response.json({ error: "not configured" }, { status: 500 });
  }

  // Cheap pre-filter on webhook metadata; confirmed again from the fetched email.
  const metaRcpts = recipientsOf(d);
  if (metaRcpts.length && !metaRcpts.some((a) => a.endsWith("@" + FORWARD_DOMAIN))) {
    return Response.json({ skipped: "not for " + FORWARD_DOMAIN });
  }

  const got = await resendFetch("/emails/receiving/" + encodeURIComponent(emailId));
  if (!got.ok || !got.body) {
    console.error("fetch received email failed", { emailId, status: got.status, name: got.body?.name });
    return Response.json({ error: "fetch failed", status: got.status }, { status: 502 });
  }
  const email = got.body as unknown as ReceivedEmail;

  const rcpts = recipientsOf(d, email);
  if (!rcpts.some((a) => a.endsWith("@" + FORWARD_DOMAIN))) {
    return Response.json({ skipped: "not for " + FORWARD_DOMAIN });
  }
  const sender = bareAddress(email.from || String(d.from || ""));
  if (sender === forwardTo && rcpts.includes(forwardTo)) {
    return Response.json({ skipped: "loop guard" });
  }

  // Attachments (download each via its temporary URL).
  const attachments: { filename: string; content: string; content_type?: string; content_id?: string }[] = [];
  const attList = await resendFetch("/emails/receiving/" + encodeURIComponent(emailId) + "/attachments");
  const attData = (attList.ok && Array.isArray(attList.body?.data) ? (attList.body!.data as Record<string, unknown>[]) : []) as Record<string, unknown>[];
  for (const a of attData) {
    const url = typeof a.download_url === "string" ? a.download_url : "";
    if (!url) continue;
    const dl = await fetch(url);
    if (!dl.ok) {
      console.error("attachment download failed", { emailId, status: dl.status });
      return Response.json({ error: "attachment download failed" }, { status: 502 });
    }
    const buf = Buffer.from(await dl.arrayBuffer());
    const cid = typeof a.content_id === "string" ? a.content_id.replace(/^<|>$/g, "") : "";
    attachments.push({
      filename: (typeof a.filename === "string" && a.filename) || "attachment",
      content: buf.toString("base64"),
      content_type: typeof a.content_type === "string" ? a.content_type : undefined,
      content_id: cid || undefined,
    });
  }

  const from = process.env.SELLINGMACHINE_FORWARD_FROM || "SellingMachine Mail <forward@weeklyhomesupply.com>";
  const subject = (email.subject || String(d.subject || "") || "(no subject)").replace(/[\r\n]+/g, " ").slice(0, 998);
  const originalFrom = (email.headers && (email.headers.from || email.headers.From)) || email.from || sender;
  const replyTo = (email.reply_to && email.reply_to.length ? email.reply_to[0] : "") || sender;

  const headerText =
    "Forwarded email to " + rcpts.filter((a) => a.endsWith("@" + FORWARD_DOMAIN)).join(", ") + "\n" +
    "From: " + originalFrom + "\n" +
    "Reply to this email to answer the sender directly.\n\n";
  const headerHtml =
    '<p style="color:#555;font-size:13px">Forwarded email to ' + esc(rcpts.filter((a) => a.endsWith("@" + FORWARD_DOMAIN)).join(", ")) +
    "<br>From: <b>" + esc(originalFrom) + "</b><br>Reply to this email to answer the sender directly.</p><hr>";

  const payload: Record<string, unknown> = {
    from,
    to: [forwardTo],
    subject,
    reply_to: replyTo || undefined,
    text: headerText + (email.text || ""),
    bcc: ownerBcc(from),
  };
  if (email.html) payload.html = headerHtml + email.html;
  if (attachments.length) payload.attachments = attachments;

  const sent = await resendFetch("/emails", {
    method: "POST",
    headers: { "Idempotency-Key": "sm-fwd-" + emailId },
    body: JSON.stringify(payload),
  });
  if (!sent.ok) {
    console.error("forward send failed", { emailId, status: sent.status, name: sent.body?.name, message: sent.body?.message });
    return Response.json({ error: "forward failed", status: sent.status }, { status: 502 });
  }
  console.log("forwarded inbound email", { emailId, forwardedId: sent.body?.id });
  return Response.json({ forwarded: true, id: sent.body?.id });
}
