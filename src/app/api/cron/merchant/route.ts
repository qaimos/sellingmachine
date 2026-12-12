import { assertCron } from "@/lib/jobs/run";
import { syncEnabledMerchantStores } from "@/lib/modules/google-merchant/run";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const denied = assertCron(request);
  if (denied) return denied;
  const result = await syncEnabledMerchantStores((domain) => `https://${domain}`);
  return Response.json(result);
}
