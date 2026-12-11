import { headers } from "next/headers";
import { requestOrigin } from "@/lib/host";
import { assertCron, runTrackingSync } from "@/lib/jobs/run";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const denied = assertCron(request);
  if (denied) return denied;
  const result = await runTrackingSync(requestOrigin(await headers()));
  return Response.json(result);
}
