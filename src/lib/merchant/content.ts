import { createSign } from "node:crypto";
import { toContentApiProduct, visibleFeedItems, type FeedStore, type FeedVariant } from "../feed/google";
import { redactMerchantText } from "./redact";

export function signServiceAccountJwt(input: { email: string; privateKey: string; now?: number }): string {
  const now = input.now ?? Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = base64url(
    JSON.stringify({
      iss: input.email,
      scope: "https://www.googleapis.com/auth/content",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    }),
  );
  const unsigned = `${header}.${claim}`;
  const signer = createSign("RSA-SHA256");
  signer.update(unsigned);
  signer.end();
  return `${unsigned}.${signer.sign(input.privateKey).toString("base64url")}`;
}

function base64url(value: string): string {
  return Buffer.from(value).toString("base64url");
}

export type PushResult =
  | { ok: true; pushed: number; errors: string[] }
  | { ok: false; reason: string };

/**
 * Inserts products through the Merchant Center Content API.
 * No-op with a clear reason when the service account is not configured.
 */
export async function pushMerchantProducts(input: {
  store: FeedStore;
  items: FeedVariant[];
  origin: string;
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
  credentials?: { merchantId: string; email: string; privateKey: string };
}): Promise<PushResult> {
  const env = input.env ?? process.env;
  const merchantId = input.credentials?.merchantId || env.GOOGLE_MERCHANT_ID;
  const email = input.credentials?.email || env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const privateKey = (input.credentials?.privateKey || env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY)?.replace(/\\n/g, "\n");
  if (!merchantId || !email || !privateKey) {
    return { ok: false, reason: "Google Merchant credentials are not configured." };
  }
  const fetchImpl = input.fetchImpl ?? fetch;
  const assertion = signServiceAccountJwt({ email, privateKey });
  const tokenResponse = await fetchImpl("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  const tokenJson = (await tokenResponse.json()) as { access_token?: string; error?: string };
  if (!tokenResponse.ok || !tokenJson.access_token) {
    return { ok: false, reason: tokenJson.error || `Google token request failed (${tokenResponse.status}).` };
  }
  const items = visibleFeedItems(input.items, true);
  const errors: string[] = [];
  let pushed = 0;
  for (const item of items) {
    const product = toContentApiProduct(item, input.store, input.origin);
    const response = await fetchImpl(
      `https://shoppingcontent.googleapis.com/content/v2.1/${encodeURIComponent(merchantId)}/products`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${tokenJson.access_token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(product),
      },
    );
    if (!response.ok) {
      const text = await response.text();
      errors.push(redactMerchantText(`${item.sku}: ${text}`));
    } else {
      pushed += 1;
    }
  }
  return { ok: true, pushed, errors };
}
