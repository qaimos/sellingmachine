export function normalizeHost(host: string): string {
  let value = host.trim().toLowerCase();
  if (value.startsWith("[")) {
    const end = value.indexOf("]");
    return end === -1 ? value : value.slice(1, end);
  }
  return value.replace(/:\d+$/, "");
}

export type StoreHost = {
  id: string;
  slug: string;
  domain: string;
  aliases: string;
};

export function hostsFor(store: Pick<StoreHost, "domain" | "aliases">): string[] {
  return [store.domain, ...store.aliases.split(",")]
    .map((host) => normalizeHost(host))
    .filter(Boolean);
}

export function matchStore<T extends StoreHost>(stores: T[], hostHeader: string): T | undefined {
  const host = normalizeHost(hostHeader);
  return stores.find((store) => hostsFor(store).includes(host));
}

export function requestOrigin(headers: { get(name: string): string | null }): string {
  const proto = headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || "http";
  const host = headers.get("x-forwarded-host")?.split(",")[0]?.trim() || headers.get("host") || "localhost:3000";
  return `${proto}://${host}`;
}
