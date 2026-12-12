export type WarehouseStock = { countryCode?: string; totalInventory?: number };

/** Prefer a CJ warehouse in the destination country, then CN, then US. */
export function chooseCjOrigin(input: { shipToCountry: string; inventories: WarehouseStock[] }): "US" | "CN" {
  const stock = (code: string) =>
    input.inventories.some((row) => (row.countryCode || "").toUpperCase() === code && (row.totalInventory ?? 0) > 0);
  const destination = input.shipToCountry.toUpperCase();
  if (destination === "US" && stock("US")) return "US";
  if (destination === "CN" && stock("CN")) return "CN";
  if (stock("CN")) return "CN";
  if (stock("US")) return "US";
  return "CN";
}
