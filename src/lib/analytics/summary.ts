import { db } from "../db";
import { rankCountries, type CountryViews } from "./country";

/** Top page-view countries. Rows with a null country are left out. */
export async function topPageViewCountries(storeId: string, take = 10): Promise<CountryViews[]> {
  const rows = await db().analyticsEvent.groupBy({
    by: ["country"],
    where: { storeId, type: "page_view", country: { not: null } },
    _count: { _all: true },
  });
  return rankCountries(
    rows.map((row) => ({ country: row.country, views: row._count._all })),
    take,
  );
}
