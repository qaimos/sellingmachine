import Link from "next/link";
import { AdminFrame } from "@/components/admin-frame";
import { syncStock } from "@/lib/admin/actions";
import { db } from "@/lib/db";
import { formatMoney } from "@/lib/money";
import { getAdminStore } from "@/lib/store/current";

export default async function ProductsPage() {
  const store = await getAdminStore();
  const products = store ? await db().product.findMany({ where: { storeId: store.id }, include: { variants: true }, orderBy: { title: "asc" } }) : [];
  return (
    <AdminFrame>
      <h1>Products</h1>
      <p>
        <Link href="/admin/products/new">New product</Link> · <Link href="/admin/products/import">Import from supplier</Link>
      </p>
      <form action={syncStock}><button className="btn" type="submit">Sync supplier stock</button></form>
      <table>
        <thead><tr><th>Product</th><th>Status</th><th>Stock</th><th>Price</th></tr></thead>
        <tbody>
          {products.map((product) => (
            <tr key={product.id}>
              <td><Link href={`/admin/products/${product.id}`}>{product.title}</Link></td>
              <td>{product.status}</td>
              <td>{product.variants.reduce((sum, variant) => sum + variant.stock, 0)}</td>
              <td>{formatMoney(product.variants[0]?.priceCents ?? 0, store?.currency || "USD")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </AdminFrame>
  );
}
