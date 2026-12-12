import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Chrome } from "@/components/chrome";
import { getCurrentStore } from "@/lib/store/current";

const keys = {
  shipping: "policyShipping",
  returns: "policyReturns",
  privacy: "policyPrivacy",
  terms: "policyTerms",
} as const;

const titles = { shipping: "Shipping policy", returns: "Returns and refunds", privacy: "Privacy policy", terms: "Terms of service" } as const;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  return { title: titles[slug as keyof typeof titles] ?? "Policy", alternates: { canonical: `/policies/${slug}` } };
}

export default async function PolicyPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!(slug in keys)) notFound();
  const store = await getCurrentStore();
  if (!store) notFound();
  const body = store[keys[slug as keyof typeof keys]];
  return (
    <Chrome store={store}>
      <article className="wrap policy" style={{ padding: "28px 0 64px", maxWidth: 760 }}>
        <h1>{titles[slug as keyof typeof titles]}</h1>
        <div className="policy-body">{body.split(/\n{2,}/).map((para, i) => <p key={i}>{para}</p>)}</div>
      </article>
    </Chrome>
  );
}
