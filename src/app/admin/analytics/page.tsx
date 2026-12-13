import { topPageViewCountries } from "@/lib/analytics/summary";
import { AdminFrame } from "@/components/admin-frame";
import { db } from "@/lib/db";
import { getAdminStore } from "@/lib/store/current";

export default async function AnalyticsPage() {
  const store = await getAdminStore();
  if (!store) return <AdminFrame><p>No store.</p></AdminFrame>;
  const [events, metrics, countries] = await Promise.all([
    db().analyticsEvent.findMany({ where: { storeId: store.id }, orderBy: { createdAt: "desc" }, take: 40 }),
    db().productMetric.findMany({ where: { product: { storeId: store.id } }, include: { product: true } }),
    topPageViewCountries(store.id),
  ]);
  const counts = events.reduce<Record<string, number>>((map, event) => {
    map[event.type] = (map[event.type] ?? 0) + 1;
    return map;
  }, {});
  return (
    <AdminFrame>
      <h1>Analytics</h1>
      <p>Recent events in this sample: {Object.entries(counts).map(([type, count]) => `${type} ${count}`).join(" · ") || "none yet"}.</p>
      <h2>Top countries</h2>
      <p>Page views by visitor country.</p>
      <div className="table-scroll">
        <table>
          <thead><tr><th>Country</th><th>Views</th></tr></thead>
          <tbody>
            {countries.length ? countries.map((row) => (
              <tr key={row.country}>
                <td>{row.country}</td>
                <td>{row.views}</td>
              </tr>
            )) : (
              <tr><td colSpan={2}>None yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <h2>Products</h2>
      <div className="table-scroll">
        <table>
          <thead><tr><th>Product</th><th>Views</th><th>Carts</th><th>Checkouts</th><th>Sales</th></tr></thead>
          <tbody>
            {metrics.map((metric) => (
              <tr key={metric.productId}>
                <td>{metric.product.title}</td>
                <td>{metric.views}</td>
                <td>{metric.addToCarts}</td>
                <td>{metric.checkouts}</td>
                <td>{metric.sales}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h2>Latest events</h2>
      <div className="table-scroll">
        <table>
          <thead><tr><th>When</th><th>Type</th><th>Path</th><th>Country</th><th>Referrer</th><th>UTM</th></tr></thead>
          <tbody>
            {events.map((event) => (
              <tr key={event.id}>
                <td>{event.createdAt.toISOString().slice(0, 16)}</td>
                <td>{event.type}</td>
                <td>{event.path}</td>
                <td>{event.country || "—"}</td>
                <td>{event.referrer || "—"}</td>
                <td>{event.utmSource || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </AdminFrame>
  );
}
