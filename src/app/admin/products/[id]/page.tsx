import { notFound } from "next/navigation";
import { AdminFrame } from "@/components/admin-frame";
import { saveProduct } from "@/lib/admin/actions";
import { db } from "@/lib/db";
import { getAdminStore } from "@/lib/store/current";

export default async function EditProductPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; saved?: string }> }) {
  const { id } = await params;
  const query = await searchParams;
  const store = await getAdminStore();
  const product = store ? await db().product.findFirst({ where: { id, storeId: store.id }, include: { variants: true } }) : null;
  if (!product) notFound();
  return (
    <AdminFrame>
      <h1>{product.title}</h1>
      {query.error ? <p className="notice">{query.error}</p> : null}
      {query.saved ? <p>Saved.</p> : null}
      {product.status === "draft" ? <p className="notice">This is a sample. It stays off the shop and the product feed until you set a price and choose active.</p> : null}
      <form action={saveProduct} className="stack panel">
        <input type="hidden" name="id" value={product.id} />
        <label>Title <input name="title" defaultValue={product.title} /></label>
        <label>Description <textarea name="description" defaultValue={product.description} /></label>
        <label>SEO title <input name="seoTitle" defaultValue={product.seoTitle} /></label>
        <label>SEO description <textarea name="seoDescription" defaultValue={product.seoDescription} /></label>
        <label>Brand <input name="brand" defaultValue={product.brand} /></label>
        <label>Print file URL (POD artwork) <input name="printFileUrl" defaultValue={product.printFileUrl ?? ""} placeholder="https://... (required for Printful, Printify blueprint, and Gelato orders)" /></label>
        <label>Print placement (optional) <input name="printPlacement" defaultValue={product.printPlacement ?? ""} placeholder="default or front" /></label>
        <label>
          Status
          <select name="status" defaultValue={product.status}>
            <option value="draft">draft</option>
            <option value="active">active</option>
            <option value="hidden">hidden</option>
            <option value="retired">retired</option>
          </select>
        </label>
        {product.variants.map((variant) => (
          <fieldset key={variant.id}>
            <legend>{variant.sku} · {variant.title}</legend>
            <label>Price cents <input name={`price-${variant.id}`} type="number" defaultValue={variant.priceCents} /></label>
            <label>Landed cost cents <input name={`cost-${variant.id}`} type="number" defaultValue={variant.costCents} /></label>
            <label>Stock <input name={`stock-${variant.id}`} type="number" defaultValue={variant.stock} /></label>
            <label>Variant print file URL override <input name={`printFileUrl-${variant.id}`} defaultValue={variant.printFileUrl ?? ""} placeholder="Optional override" /></label>
          </fieldset>
        ))}
        <button className="btn" type="submit">Save</button>
      </form>
    </AdminFrame>
  );
}
