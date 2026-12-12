import { AdminFrame } from "@/components/admin-frame";
import { importProduct } from "@/lib/admin/actions";
import { listConnectors } from "@/lib/suppliers/registry";

export default async function ImportPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <AdminFrame>
      <h1>Import a supplier product</h1>
      <p>CJ Dropshipping uses a product id from API 2.0. The example connector accepts <code>EX-MUG-01</code> with no network call. Manual fulfillment does not import a catalog. AliExpress is listed so it can be configured, and import is not available yet. The retail price is set at the profit floor.</p>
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
