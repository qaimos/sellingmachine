import { assertCron, runImprovementLoop } from "@/lib/jobs/run";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const denied = assertCron(request);
  if (denied) return denied;
  const result = await runImprovementLoop();
  return Response.json(result);
}
