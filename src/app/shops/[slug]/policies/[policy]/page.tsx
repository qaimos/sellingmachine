import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Chrome } from "@/components/chrome";
import { loadQuickStore } from "@/lib/quick-setup/present";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false, follow: false } };

const keys = {
  shipping: "policyShipping",
  returns: "policyReturns",
  privacy: "policyPrivacy",
  terms: "policyTerms",
} as const;

const titles = { shipping: "Shipping policy", returns: "Returns and refunds", privacy: "Privacy policy", terms: "Terms of service" } as const;

export default async function ShopPolicyPage({ params }: { params: Promise<{ slug: string; policy: string }> }) {
  const { slug, policy } = await params;
  if (!(policy in keys)) notFound();
  const loaded = await loadQuickStore(slug);
  if (!loaded) notFound();
  const body = loaded.store[keys[policy as keyof typeof keys]];
  return (
    <div style={{ background: loaded.store.themeBackground, color: loaded.store.themeInk, minHeight: "100vh" }}>
      <Chrome store={loaded.store} prefix={`/shops/${loaded.store.slug}`} footerNote="Starter policy draft. Replace it before you sell.">
        <article className="wrap policy" style={{ padding: "28px 0 64px", maxWidth: 760 }}>
          <p className="kicker">Draft</p>
          <h1>{titles[policy as keyof typeof titles]}</h1>
          <div className="policy-body">{body.split(/\n{2,}/).map((para, index) => <p key={index}>{para}</p>)}</div>
        </article>
      </Chrome>
    </div>
  );
}
