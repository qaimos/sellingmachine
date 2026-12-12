import { pushMerchantProducts } from "../../merchant/content";
import { redactMerchantText } from "../../merchant/redact";
import type { FeedStore, FeedVariant } from "../../feed/google";
import { googleMerchantConfigSchema, resolveGoogleCredentials } from "./config";

export type MerchantSyncResult = {
  ok: boolean;
  pushedCount: number;
  errors: string[];
  reason?: string;
  status: string;
};

export async function syncGoogleMerchantCatalog(input: {
  config: unknown;
  env?: NodeJS.ProcessEnv;
  store: FeedStore;
  items: FeedVariant[];
  origin: string;
  fetchImpl?: typeof fetch;
}): Promise<MerchantSyncResult> {
  const config = googleMerchantConfigSchema.parse(input.config ?? {});
  const credentials = resolveGoogleCredentials(config, input.env ?? process.env);
  if (!credentials.ok) {
    return finish(false, 0, [], credentials.reason);
  }
  try {
    const result = await pushMerchantProducts({
      store: input.store,
      items: input.items,
      origin: input.origin,
      env: input.env,
      fetchImpl: input.fetchImpl,
      credentials: {
        merchantId: credentials.merchantId,
        email: credentials.email,
        privateKey: credentials.privateKey,
      },
    });
    if (!result.ok) return finish(false, 0, [], redactMerchantText(result.reason));
    return finish(true, result.pushed, result.errors.map(redactMerchantText));
  } catch {
    return finish(false, 0, [], "Google Merchant sync failed before any product was sent.");
  }
}

function finish(ok: boolean, pushedCount: number, errors: string[], reason?: string): MerchantSyncResult {
  const status = JSON.stringify(reason ? { ok, reason } : { ok, pushedCount, errors });
  return { ok, pushedCount, errors, ...(reason ? { reason } : {}), status };
}
