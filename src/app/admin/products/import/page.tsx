import { AdminFrame } from "@/components/admin-frame";
import { importProduct } from "@/lib/admin/actions";
import { listConnectors } from "@/lib/suppliers/registry";

export default async function ImportPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <AdminFrame>
      <h1>Import a supplier product</h1>
      <p>External IDs by connector: <strong>CJ Dropshipping</strong> uses a CJ API 2.0 product ID; <strong>AliExpress</strong> uses an AliExpress product ID (e.g. <code>1005006123456789</code>); <strong>Printful</strong> uses a catalog product ID (e.g. <code>71</code>); <strong>Printify</strong> uses <code>blueprintId</code>, <code>blueprintId:printProviderId</code>, or <code>shop:productId</code>; <strong>Gelato</strong> uses a <code>productUid</code>; <strong>Example</strong> accepts <code>EX-MUG-01</code> offline. Retail prices are set at the profit floor.</p>
      {error ? <p className="notice">{error}</p> : null}
      <form action={importProduct} className="stack panel">
        <label>
          Connector
          <select name="connector">
            {listConnectors().map((connector) => (
              <option key={connector.id} value={connector.id}>{connector.name}</option>
            ))}
          </select>
        </label>
        <label>External product id <input name="externalId" required placeholder="CJ product id or EX-MUG-01" /></label>
        <button className="btn" type="submit">Import</button>
      </form>
    </AdminFrame>
  );
}
