/**
 * Owner copy rule (V S, 17 Dec 2026): anything sent FROM an address at
 * weeklyhomesupply.com (e.g. sellingmachine@ or forward@) must also go to the
 * owner's inbox as a BCC.
 *
 * The owner's address is NOT stored in this repository (it is public). It is
 * read from the OWNER_BCC_EMAIL environment variable (SELLINGMACHINE_FORWARD_TO
 * is accepted as a fallback). If neither is set, no BCC is added.
 *
 * Use ownerBcc(from, existingBcc) whenever sending mail, or call
 * sendFromSellingMachine() below, which applies it automatically.
 */
export const OWNER_COPY_DOMAIN = "weeklyhomesupply.com";

/** Owner address from env, lower-cased; "" when not configured. */
export function ownerCopyAddress(env: NodeJS.ProcessEnv = process.env): string {
  return bareAddress(env.OWNER_BCC_EMAIL || env.SELLINGMACHINE_FORWARD_TO || "");
}

export function bareAddress(value: string | null | undefined): string {
  if (!value) return "";
  const m = String(value).match(/<([^>]+)>/);
  return (m ? m[1] : String(value)).trim().toLowerCase();
}

export function isOwnerCopySender(from: string | null | undefined): boolean {
  return bareAddress(from).endsWith("@" + OWNER_COPY_DOMAIN);
}

/** Returns the BCC list with the owner added when the sender is on weeklyhomesupply.com. */
export function ownerBcc(from: string | null | undefined, bcc?: string[] | string | null): string[] | undefined {
  const list = (Array.isArray(bcc) ? bcc : bcc ? [bcc] : []).map((b) => b.trim()).filter(Boolean);
  const owner = ownerCopyAddress();
  if (owner && isOwnerCopySender(from) && !list.some((b) => bareAddress(b) === owner)) {
    list.push(owner);
  }
  return list.length ? list : undefined;
}

/**
 * Send an email from an address at weeklyhomesupply.com (e.g.
 * sellingmachine@weeklyhomesupply.com). BCCs the owner when OWNER_BCC_EMAIL is set.
 */
export async function sendFromSellingMachine(input: {
  to: string | string[];
  subject: string;
  text: string;
  html?: string;
  from?: string;
  replyTo?: string;
  idempotencyKey?: string;
}): Promise<{ id?: string; error?: string }> {
  const key = process.env.RESEND_API_KEY;
  if (!key) return { error: "RESEND_API_KEY is not set" };
  const from = input.from || "SellingMachine <sellingmachine@weeklyhomesupply.com>";
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
      ...(input.idempotencyKey ? { "Idempotency-Key": input.idempotencyKey } : {}),
    },
    body: JSON.stringify({
      from,
      to: Array.isArray(input.to) ? input.to : [input.to],
      subject: input.subject,
      text: input.text,
      html: input.html,
      reply_to: input.replyTo,
      bcc: ownerBcc(from),
    }),
  });
  const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
  if (!res.ok) return { error: body.message || "send failed (" + res.status + ")" };
  return { id: body.id };
}
