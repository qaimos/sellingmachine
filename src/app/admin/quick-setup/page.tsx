import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { QuickSetupWizard } from "@/components/quick-setup-wizard";
import { adminAuthed } from "@/lib/auth";
import { publicState, QUICK_SETUP_COOKIE } from "@/lib/quick-setup/config";
import { handleQuickSetup } from "@/lib/quick-setup/handle";
import { prismaQuickRepo } from "@/lib/quick-setup/repo";

export const dynamic = "force-dynamic";

export default async function QuickSetupPage() {
  if (!(await adminAuthed())) redirect("/admin/login");
  if (!process.env.DATABASE_URL) {
    return (
      <main className="qs">
        <section className="qs-panel">
          <h1>Quick setup needs a database</h1>
          <p>Set DATABASE_URL, run the migration, then sign in again.</p>
        </section>
      </main>
    );
  }
  const headerList = await headers();
  const host = headerList.get("x-forwarded-host") || headerList.get("host") || "localhost";
  const storeId = (await cookies()).get(QUICK_SETUP_COOKIE)?.value ?? null;
  let initial = publicState(null, null);
  try {
    const result = await handleQuickSetup({
      authed: true,
      method: "GET",
      body: null,
      host,
      storeId,
      env: process.env,
      repo: prismaQuickRepo(),
    });
    initial = result.body;
  } catch {
    initial = publicState(null, null);
  }
  return <QuickSetupWizard initial={initial} />;
}
