import { AdminFrame } from "@/components/admin-frame";
import { createProduct } from "@/lib/admin/actions";

export default async function NewProductPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <AdminFrame>
      <h1>New product</h1>
      {error ? <p className="notice">{error}</p> : null}
      <form action={createProduct} className="stack panel">
        <label>Title <input name="title" required /></label>
        <label>Description <textarea name="description" /></label>
        <label>Brand <input name="brand" /></label>
        <label>SKU <input name="sku" /></label>
        <label>Price (cents) <input name="priceCents" type="number" required /></label>
        <label>Supplier landed cost (cents) <input name="costCents" type="number" required /></label>
        <label>Stock <input name="stock" type="number" defaultValue={0} /></label>
        <label>Image path <input name="image" defaultValue="/products/mug.png" /></label>
        <button className="btn" type="submit">Create</button>
      </form>
    </AdminFrame>
  );
}
