import Link from "next/link";
import { AdminFrame } from "@/components/admin-frame";
import { listModuleSnapshots } from "@/lib/modules/state";
import { getAdminStore } from "@/lib/store/current";

export default async function ModulesPage() {
  const store = await getAdminStore();
  if (!store) return <AdminFrame><p>Create a store first.</p></AdminFrame>;
  const modules = await listModuleSnapshots(store.id);
  return (
    <AdminFrame>
      <h1>Modules</h1>
      <p>Each module is saved on this store. Turning one off does not change the others, and conversion rules stay off until you enable them.</p>
      <div className="module-grid">
        {modules.map((module) => (
          <article className="panel" key={module.id}>
            <p className="kicker">{module.category}</p>
            <h2>{module.name}</h2>
            <p>{module.description}</p>
            <p>{module.enabled ? "Enabled" : "Disabled"}{module.lastSyncAt ? ` · last sync ${module.lastSyncAt}` : ""}</p>
            <Link href={`/admin/modules/${module.id}`}>Open</Link>
          </article>
        ))}
      </div>
    </AdminFrame>
  );
}
