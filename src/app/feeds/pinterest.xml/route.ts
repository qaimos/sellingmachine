import { serveSocialFeed } from "@/lib/modules/social-feeds/serve";

export const dynamic = "force-dynamic";

export async function GET() {
  return serveSocialFeed("pinterest");
}
