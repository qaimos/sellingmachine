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

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  return { title: slug.slice(0, 1).toUpperCase() + slug.slice(1) };
}

export default async function PolicyPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!(slug in keys)) notFound();
  const store = await getCurrentStore();
  if (!store) notFound();
  const body = store[keys[slug as keyof typeof keys]];
  return (
    <Chrome store={store}>
      <article className="wrap" style={{ padding: "28px 0 64px", maxWidth: 720 }}>
        <h1>{slug[0]?.toUpperCase()}{slug.slice(1)}</h1>
        <p>{body}</p>
      </article>
    </Chrome>
  );
}
