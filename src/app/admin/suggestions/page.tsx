import { AdminFrame } from "@/components/admin-frame";
import { resolveSuggestion } from "@/lib/admin/actions";
import { db } from "@/lib/db";
import { getAdminStore } from "@/lib/store/current";

export default async function SuggestionsPage({ searchParams }: { searchParams: Promise<{ message?: string }> }) {
  const { message } = await searchParams;
  const store = await getAdminStore();
  const suggestions = store ? await db().suggestion.findMany({ where: { storeId: store.id }, orderBy: { createdAt: "desc" }, take: 100 }) : [];
  return (
    <AdminFrame>
      <h1>Approval queue</h1>
      <p>Nothing here changes a price, retires a product, or imports a supplier item until you approve it. Out-of-stock items are already hidden when that guardrail is on.</p>
      {message ? <p className="notice">{message}</p> : null}
      {suggestions.map((suggestion) => (
        <article className="panel" key={suggestion.id}>
          <p className="kicker">{suggestion.type} · {suggestion.status}</p>
          <h2>{suggestion.title}</h2>
          <p>{suggestion.reason}</p>
          {suggestion.status === "pending" ? (
            <form action={resolveSuggestion}>
              <input type="hidden" name="id" value={suggestion.id} />
              <button className="btn" name="decision" value="approve" type="submit">Approve</button>
              <button className="btn secondary" name="decision" value="reject" type="submit">Reject</button>
            </form>
          ) : null}
        </article>
      ))}
    </AdminFrame>
  );
}
