import Link from "next/link";
import { redirect } from "next/navigation";
import { adminAuthed } from "@/lib/auth";
import { db } from "@/lib/db";
import { selectStore, logout } from "@/lib/admin/actions";
import { getAdminStore } from "@/lib/store/current";
import { BUILT_BY_URL, showBuiltBy } from "@/lib/built-by";

export async function AdminFrame({ children }: { children: React.ReactNode }) {
  if (!(await adminAuthed())) redirect("/admin/login");
  const store = await getAdminStore();
  const stores = await db().store.findMany({ orderBy: { name: "asc" } });
  return (
    <div className="admin">
      <div className="wrap">
        <header className="mast">
          <Link className="mark" href="/admin">
            <i aria-hidden="true" />
            <strong>Admin</strong>
          </Link>
          <nav className="nav">
            <Link href="/admin/products">Products</Link>
            <Link href="/admin/studio">T-shirt studio</Link>
            <Link href="/admin/orders">Orders</Link>
            <Link href="/admin/suggestions">Queue</Link>
            <Link href="/admin/analytics">Analytics</Link>
            <Link href="/admin/modules">Modules</Link>
            <Link href="/admin/settings">Settings</Link>
            <Link href="/admin/quick-setup">Quick setup</Link>
            <Link href="/">Store</Link>
          </nav>
        </header>
        <form action={selectStore} className="nav" style={{ padding: "12px 0" }}>
          <label>
            Store
            <select name="storeId" defaultValue={store?.id}>
              {stores.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} ({item.domain})
                </option>
              ))}
            </select>
          </label>
          <button className="btn secondary" type="submit">Switch</button>
          <button className="btn secondary" formAction={logout} type="submit">Log out</button>
        </form>
        {children}
        {showBuiltBy() ? (
          <footer className="admin-built-by muted small">
            Built by <a href={BUILT_BY_URL} rel="noopener">qaimos.co.uk</a>
          </footer>
        ) : null}
      </div>
    </div>
  );
}
