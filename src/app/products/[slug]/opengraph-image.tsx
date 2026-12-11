import { ImageResponse } from "next/og";
import { getCurrentStore, visibleProduct } from "@/lib/store/current";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const store = await getCurrentStore();
  const product = store ? await visibleProduct(store.id, slug) : null;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "flex-end", background: "#1c1915", color: "#f3ecdf", padding: 64 }}>
        <div style={{ fontSize: 28, letterSpacing: 4, textTransform: "uppercase" }}>{store?.name ?? "SellingMachine"}</div>
        <div style={{ fontSize: 72, lineHeight: 1, marginTop: 16 }}>{product?.title ?? "Product"}</div>
      </div>
    ),
    size,
  );
}
