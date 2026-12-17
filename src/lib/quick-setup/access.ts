import { hostsFor, normalizeHost } from "../host";

/** Stores Quick setup must never rewrite, including the seeded demo. */
export const PROTECTED_SLUGS = ["weekly-home-supply", "softly-home", "kiln"] as const;

const PROTECTED_HOSTS = ["weeklyhomesupply.com", "shopsoftlyhome.com"];

export type StoreIdentity = {
  slug: string;
  domain: string;
  aliases?: string;
};

export function isProtectedHost(host: string): boolean {
  const value = normalizeHost(host);
  if (!value) return false;
  return PROTECTED_HOSTS.some((name) => value === name || value.endsWith(`.${name}`));
}

export function isProtectedStore(store: StoreIdentity): boolean {
  if ((PROTECTED_SLUGS as readonly string[]).includes(store.slug)) return true;
  return hostsFor({ domain: store.domain, aliases: store.aliases ?? "" }).some((host) => isProtectedHost(host));
}

export function assertQuickSetupSession(authed: boolean): { ok: true } | { ok: false; status: 401; error: string } {
  if (!authed) return { ok: false, status: 401, error: "Sign in to the admin before using Quick setup." };
  return { ok: true };
}

/**
 * A store can be rewritten only when this admin session created it via Quick setup,
 * it is not a live or demo shop, and it has no orders or outside products.
 */
export function assertStoreWritable(input: {
  authed: boolean;
  store: StoreIdentity;
  origin: string | null;
  orderCount: number;
  foreignProductCount: number;
}): { ok: true } | { ok: false; status: 401 | 403; error: string } {
  const session = assertQuickSetupSession(input.authed);
  if (!session.ok) return session;
  if (isProtectedStore(input.store) || input.origin !== "quick-setup") {
    return { ok: false, status: 403, error: "Quick setup cannot change this store." };
  }
  if (input.orderCount > 0) {
    return { ok: false, status: 403, error: "This store has orders, so Quick setup will not rewrite it." };
  }
  if (input.foreignProductCount > 0) {
    return { ok: false, status: 403, error: "This store has products Quick setup did not create." };
  }
  return { ok: true };
}

export function chooseDomain(input: {
  host: string;
  owner: StoreIdentity & { id: string } | null;
  selfId: string | null;
  slug: string;
}): { domain: string; aliases: string; bound: boolean } {
  const host = normalizeHost(input.host.split(",")[0] || "");
  const ownerIsSelf = Boolean(input.owner && input.selfId && input.owner.id === input.selfId);
  const blockedByOwner = Boolean(input.owner && !ownerIsSelf);
  const placeholder = !host || host === "shop.local" || host.endsWith(".shop.local");
  if (host && !placeholder && !blockedByOwner && !isProtectedHost(host) && !(input.owner && isProtectedStore(input.owner))) {
    const aliases = host === "localhost" ? "127.0.0.1" : host === "127.0.0.1" ? "localhost" : "";
    return { domain: host, aliases, bound: true };
  }
  const leaf = input.slug.replace(/[^a-z0-9-]/g, "").replace(/^-+|-+$/g, "") || "shop";
  return { domain: `${leaf}.shop.local`, aliases: "", bound: false };
}
