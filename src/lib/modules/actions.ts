"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { requestOrigin } from "../host";
import { getAdminStore } from "../store/current";
import { configFromForm } from "./forms";
import { runStoreMerchantSync } from "./google-merchant/run";
import { getModule } from "./registry";
import { saveModuleSettings } from "./state";

async function requireStore() {
  const store = await getAdminStore();
  if (!store) redirect("/admin/login");
  return store;
}

export async function saveModuleForm(formData: FormData) {
  const store = await requireStore();
  const moduleId = String(formData.get("moduleId") || "");
  if (!getModule(moduleId)) redirect("/admin/modules");
  const parsed = configFromForm(moduleId, formData);
  if (!parsed.ok) redirect(`/admin/modules/${moduleId}?error=${encodeURIComponent(parsed.error)}`);
  try {
    await saveModuleSettings(store.id, moduleId, { enabled: formData.get("enabled") === "on", config: parsed.config });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not save this module.";
    redirect(`/admin/modules/${moduleId}?error=${encodeURIComponent(message)}`);
  }
  redirect(`/admin/modules/${moduleId}?saved=1`);
}

export async function syncGoogleNow() {
  const store = await requireStore();
  const headerList = await headers();
  const outcome = await runStoreMerchantSync(store.id, requestOrigin(headerList));
  const message = outcome.ok
    ? `Pushed ${outcome.pushedCount}.${outcome.errors.length ? ` ${outcome.errors.length} item errors.` : ""}`
    : outcome.reason || "Sync failed.";
  redirect(`/admin/modules/google-merchant?message=${encodeURIComponent(message)}`);
}
