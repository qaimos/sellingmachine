"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { autoToneForShirt, designPath, type DesignTone, type StudioDesign } from "@/lib/studio/designs";

type StoreOption = { id: string; name: string; domain: string; currency: string };
type SupplierStatus = { id: "printful" | "printify" | "gelato"; moduleId: string; name: string; enabled: boolean; configured: boolean };
type BlankHit = { id: string; title: string; imageUrl?: string; curated: boolean };
type Variant = {
  supplierVid: string;
  color: string;
  colorHex: string | null;
  size: string;
  costCents: number;
  shippingCents: number;
  landedCostCents: number;
  stock: number;
  imageUrl?: string;
  floorCents: number;
  suggestedCents: number;
};
type Blank = {
  supplier: string;
  id: string;
  title: string;
  imageUrl?: string;
  variants: Variant[];
  colors: { name: string; hex: string | null }[];
  sizes: string[];
};

const TEE_PATH =
  "M150 40 L215 62 Q250 98 285 62 L350 40 L440 112 L392 172 L352 142 L352 470 L148 470 L148 142 L108 172 L60 112 Z";

function money(cents: number, currency: string) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(cents / 100);
}

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error || `Request failed (HTTP ${res.status})`);
  return data;
}

export function StudioClient({
  stores,
  storeId,
  currency,
  suppliers,
  designs,
}: {
  stores: StoreOption[];
  storeId: string;
  currency: string;
  suppliers: SupplierStatus[];
  designs: StudioDesign[];
}) {
  const enabled = suppliers.filter((s) => s.enabled);
  const [supplier, setSupplier] = useState<SupplierStatus["id"] | "">(enabled[0]?.id ?? "");
  const [query, setQuery] = useState("");
  const [blanks, setBlanks] = useState<BlankHit[]>([]);
  const [blank, setBlank] = useState<Blank | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [designId, setDesignId] = useState<string | null>(designs[0]?.id ?? null);
  const [designUrl, setDesignUrl] = useState("");
  const [localPreview, setLocalPreview] = useState<string | null>(null);
  const [localName, setLocalName] = useState<string | null>(null);
  const [toneChoice, setToneChoice] = useState<"auto" | DesignTone>("auto");
  const [placement, setPlacement] = useState<"front" | "back">("front");
  const [colors, setColors] = useState<string[]>([]);
  const [sizes, setSizes] = useState<string[]>([]);
  const [previewColor, setPreviewColor] = useState<string>("");
  const [priceInput, setPriceInput] = useState<string>("");
  const [variantPrices, setVariantPrices] = useState<Record<string, string>>({});
  const [title, setTitle] = useState("");
  const [status, setStatus] = useState<"draft" | "active">("draft");
  const [mockups, setMockups] = useState<string[]>([]);
  const [mockupNote, setMockupNote] = useState<string | null>(null);
  const [published, setPublished] = useState<{ id: string; title: string; status: string; variants: number; warnings: string[] } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const currentSupplier = suppliers.find((s) => s.id === supplier);

  async function searchBlanks(nextSupplier = supplier, q = query) {
    if (!nextSupplier) return;
    setBusy("blanks");
    setError(null);
    try {
      const data = await api<{ blanks: BlankHit[] }>(
        `/api/admin/studio?action=blanks&storeId=${encodeURIComponent(storeId)}&supplier=${nextSupplier}&q=${encodeURIComponent(q)}`,
      );
      setBlanks(data.blanks);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load blanks.");
    } finally {
      setBusy(null);
    }
  }

  useEffect(() => {
    setBlank(null);
    setBlanks([]);
    if (supplier) void searchBlanks(supplier, "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supplier, storeId]);

  async function chooseBlank(id: string) {
    setBusy("blank");
    setError(null);
    try {
      const data = await api<{ blank: Blank }>(
        `/api/admin/studio?action=blank&storeId=${encodeURIComponent(storeId)}&supplier=${supplier}&blankId=${encodeURIComponent(id)}`,
      );
      setBlank(data.blank);
      const firstColors = data.blank.colors.slice(0, 3).map((c) => c.name);
      setColors(firstColors);
      setSizes(data.blank.sizes.filter((s) => ["S", "M", "L", "XL"].includes(s.toUpperCase())));
      setPreviewColor(firstColors[0] ?? data.blank.colors[0]?.name ?? "");
      setVariantPrices({});
      setMockups([]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load that blank.");
    } finally {
      setBusy(null);
    }
  }

  const previewColorInfo = blank?.colors.find((c) => c.name === previewColor) ?? blank?.colors.find((c) => colors.includes(c.name));
  const autoTone: DesignTone = previewColorInfo ? autoToneForShirt(previewColorInfo.name, previewColorInfo.hex) : "dark";
  const previewTone: DesignTone = toneChoice === "auto" ? autoTone : toneChoice;

  const designSrc = useMemo(() => {
    if (designId) return designPath(designId, previewTone);
    if (localPreview) return localPreview;
    return designUrl.trim() || null;
  }, [designId, previewTone, localPreview, designUrl]);

  /** URL the supplier can fetch. Local uploads are preview-only. */
  const publishableDesignUrl = useMemo(() => {
    if (designId) return null;
    const url = designUrl.trim();
    return /^https:\/\//i.test(url) ? url : null;
  }, [designId, designUrl]);

  const absoluteDesignForMockup = useMemo(() => {
    if (designId) return typeof window === "undefined" ? null : `${window.location.origin}${designPath(designId, previewTone)}`;
    return publishableDesignUrl;
  }, [designId, previewTone, publishableDesignUrl]);

  const selectedVariants = useMemo(() => {
    if (!blank) return [];
    return blank.variants.filter((v) => colors.includes(v.color) && sizes.includes(v.size));
  }, [blank, colors, sizes]);

  const requestedPrice = priceInput.trim() === "" ? null : Math.round(Number(priceInput) * 100);

  function priceFor(v: Variant): { cents: number; clamped: boolean } {
    const own = variantPrices[v.supplierVid];
    const requested = own != null && own.trim() !== "" ? Math.round(Number(own) * 100) : requestedPrice;
    if (requested == null || !Number.isFinite(requested)) return { cents: v.suggestedCents, clamped: false };
    if (requested < v.floorCents) return { cents: v.floorCents, clamped: true };
    return { cents: requested, clamped: false };
  }

  function toggle(list: string[], value: string, set: (next: string[]) => void) {
    set(list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);
  }

  function onFile(file: File | undefined) {
    if (!file) return;
    if (file.type !== "image/png") {
      setError("Please choose a PNG file.");
      return;
    }
    setDesignId(null);
    setLocalPreview(URL.createObjectURL(file));
    setLocalName(file.name);
  }

  const shirtHex = previewColorInfo?.hex || (previewTone === "light" ? "#222222" : "#f2f2f2");

  async function requestMockup() {
    if (!blank || !supplier) return;
    if (!absoluteDesignForMockup) {
      setError("Supplier mockups need a prebuilt design or a public https design URL.");
      return;
    }
    setBusy("mockup");
    setError(null);
    setMockupNote(null);
    try {
      const data = await api<{ images: string[]; note?: string }>("/api/admin/studio", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "mockup",
          storeId,
          supplier,
          blankId: blank.id,
          designUrl: absoluteDesignForMockup,
          placement,
          variantIds: selectedVariants.filter((v) => !previewColor || v.color === previewColor).map((v) => v.supplierVid),
        }),
      });
      setMockups(data.images);
      setMockupNote(data.note ?? (data.images.length ? null : "The supplier returned no mockup images."));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Mockup failed.");
    } finally {
      setBusy(null);
    }
  }

  async function publish() {
    if (!blank || !supplier) return;
    if (!designId && !publishableDesignUrl) {
      setError("Choose a prebuilt design or paste a public https:// PNG URL. Uploaded files can be previewed but not stored.");
      return;
    }
    setBusy("publish");
    setError(null);
    setPublished(null);
    const overrides: Record<string, number> = {};
    for (const [vid, value] of Object.entries(variantPrices)) {
      if (value.trim() !== "" && Number.isFinite(Number(value))) overrides[vid] = Math.round(Number(value) * 100);
    }
    try {
      const data = await api<{ id: string; title: string; status: string; variants: number; warnings: string[] }>("/api/admin/studio", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "publish",
          storeId,
          supplier,
          blankId: blank.id,
          designId,
          designUrl: publishableDesignUrl,
          tone: toneChoice,
          placement,
          colors,
          sizes,
          priceCents: requestedPrice,
          variantPrices: overrides,
          title: title.trim() || null,
          status,
        }),
      });
      setPublished(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Publish failed.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="studio">
      {error ? <p className="notice" role="alert">{error}</p> : null}

      <section className="panel stack">
        <h2>1. Store and supplier</h2>
        <div className="studio-row">
          <label>
            Store
            <select value={storeId} onChange={(e) => { window.location.href = `/admin/studio?store=${encodeURIComponent(e.target.value)}`; }}>
              {stores.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.domain})</option>)}
            </select>
          </label>
          {enabled.length ? (
            <label>
              Print-on-demand supplier
              <select value={supplier} onChange={(e) => setSupplier(e.target.value as SupplierStatus["id"])}>
                {enabled.map((s) => <option key={s.id} value={s.id}>{s.name}{s.configured ? "" : " (no API key yet)"}</option>)}
              </select>
            </label>
          ) : null}
        </div>
        {!enabled.length ? (
          <p className="notice">
            No print-on-demand supplier is enabled for this store. Enable Printful, Printify or Gelato in{" "}
            <Link href="/admin/modules">Admin → Modules</Link> and add its API key.
          </p>
        ) : null}
        {currentSupplier && !currentSupplier.configured ? (
          <p className="notice">{currentSupplier.name} is enabled but has no API key. Add it in <Link href={`/admin/modules/${currentSupplier.moduleId}`}>Admin → Modules → {currentSupplier.name}</Link>.</p>
        ) : null}
      </section>

      {enabled.length ? (
        <section className="panel stack">
          <h2>2. Blank T-shirt</h2>
          <form className="studio-row" onSubmit={(e) => { e.preventDefault(); void searchBlanks(); }}>
            <label>Search blanks <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="e.g. 3001, 64000, t-shirt" /></label>
            <button className="btn secondary" type="submit" disabled={busy === "blanks"}>Search</button>
          </form>
          {busy === "blanks" ? <p className="muted">Loading blanks…</p> : null}
          <div className="studio-blanks">
            {blanks.map((b) => (
              <button key={b.id} type="button" className={`studio-blank${blank?.id === b.id ? " on" : ""}`} onClick={() => void chooseBlank(b.id)}>
                {b.imageUrl ? <img src={b.imageUrl} alt="" /> : null}
                <span>{b.title}</span>
                {b.curated ? <small>Popular blank</small> : null}
              </button>
            ))}
          </div>
          {!blanks.length && busy !== "blanks" ? <p className="muted small">No blanks loaded yet. Search, or check the supplier key.</p> : null}
          {blank ? <p>Selected: <strong>{blank.title}</strong> · {blank.colors.length} colours · {blank.sizes.length} sizes</p> : null}
        </section>
      ) : null}

      {blank ? (
        <>
          <section className="panel stack">
            <h2>3. Design</h2>
            <p className="muted small">Pick a prebuilt design, or use your own PNG from a public https:// URL. Each prebuilt design has a light-ink version for dark shirts and a dark-ink version for light shirts.</p>
            <div className="studio-gallery">
              {designs.map((d) => {
                const tone = toneChoice === "auto" ? autoTone : toneChoice;
                return (
                  <button key={d.id} type="button" className={`studio-design${designId === d.id ? " on" : ""}`} style={{ background: shirtHex }} onClick={() => { setDesignId(d.id); setLocalPreview(null); }}>
                    <img src={designPath(d.id, tone)} alt={d.title} loading="lazy" />
                    <span>{d.title}</span>
                    <small>{d.style}</small>
                  </button>
                );
              })}
            </div>
            <div className="studio-row">
              <label>
                Or paste a design URL (https PNG)
                <input value={designUrl} onChange={(e) => { setDesignUrl(e.target.value); if (e.target.value) { setDesignId(null); setLocalPreview(null); } }} placeholder="https://example.com/my-design.png" />
              </label>
              <label>
                Or preview a PNG from your computer
                <input ref={fileRef} type="file" accept="image/png" onChange={(e) => onFile(e.target.files?.[0])} />
              </label>
            </div>
            {localName ? <p className="notice">{localName} is shown in the preview only. This app has no upload storage, so host the PNG somewhere public and paste its https URL to publish it.</p> : null}
            <div className="studio-row">
              <label>
                Artwork version
                <select value={toneChoice} onChange={(e) => setToneChoice(e.target.value as "auto" | DesignTone)}>
                  <option value="auto">Automatic from shirt colour</option>
                  <option value="light">Light ink (for dark shirts)</option>
                  <option value="dark">Dark ink (for light shirts)</option>
                </select>
              </label>
              <label>
                Print placement
                <select value={placement} onChange={(e) => setPlacement(e.target.value as "front" | "back")}>
                  <option value="front">Front</option>
                  <option value="back">Back</option>
                </select>
              </label>
            </div>
          </section>

          <section className="panel stack">
            <h2>4. Colours and sizes</h2>
            <p className="small">Colours</p>
            <div className="chips">
              {blank.colors.map((c) => (
                <label key={c.name} className={`chip${colors.includes(c.name) ? " on" : ""}`}>
                  <input type="checkbox" checked={colors.includes(c.name)} onChange={() => toggle(colors, c.name, setColors)} />
                  <span className="studio-swatch" style={{ background: c.hex || "#888" }} /> {c.name}
                </label>
              ))}
            </div>
            <p className="small">Sizes</p>
            <div className="chips">
              {blank.sizes.map((s) => (
                <label key={s} className={`chip${sizes.includes(s) ? " on" : ""}`}>
                  <input type="checkbox" checked={sizes.includes(s)} onChange={() => toggle(sizes, s, setSizes)} />
                  {s}
                </label>
              ))}
            </div>
          </section>

          <section className="panel stack">
            <h2>5. Preview</h2>
            <div className="studio-row">
              <label>
                Preview colour
                <select value={previewColor} onChange={(e) => setPreviewColor(e.target.value)}>
                  {(colors.length ? colors : blank.colors.map((c) => c.name)).map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              <button className="btn secondary" type="button" onClick={() => void requestMockup()} disabled={busy === "mockup"}>
                {busy === "mockup" ? "Asking supplier…" : "Get supplier mockup"}
              </button>
            </div>
            <div className="studio-preview">
              <svg viewBox="0 0 500 500" role="img" aria-label={`${previewColor || "Shirt"} T-shirt preview, ${placement}`}>
                <path d={TEE_PATH} fill={shirtHex} stroke="#00000055" strokeWidth="4" strokeLinejoin="round" />
                <path d="M215 62 Q250 98 285 62" fill="none" stroke="#00000055" strokeWidth="4" />
                {designSrc ? (
                  <image
                    href={designSrc}
                    x={placement === "front" ? 185 : 190}
                    y={placement === "front" ? 120 : 110}
                    width="130"
                    height="156"
                    preserveAspectRatio="xMidYMid meet"
                    opacity={placement === "back" ? 0.85 : 1}
                  />
                ) : null}
              </svg>
              <p className="muted small">
                {placement === "front" ? "Front" : "Back"} print · {previewTone === "light" ? "light ink" : "dark ink"}
                {toneChoice === "auto" ? " (chosen automatically for this shirt colour)" : ""}
                {placement === "back" ? " · back prints are shown slightly faded" : ""}
              </p>
            </div>
            {mockupNote ? <p className="muted small">{mockupNote}</p> : null}
            {mockups.length ? (
              <div className="studio-mockups">
                {mockups.map((src) => <img key={src} src={src} alt="Supplier mockup" />)}
              </div>
            ) : null}
          </section>

          <section className="panel stack">
            <h2>6. Costs and price</h2>
            <label>
              Price for all selected variants ({currency})
              <input type="number" step="0.01" min="0" value={priceInput} onChange={(e) => setPriceInput(e.target.value)} placeholder="Leave blank to use the suggested price" />
            </label>
            <p className="muted small">The suggested price is the profit floor plus about 30%, rounded to .99. Prices below a variant&apos;s floor are raised to the floor when you publish.</p>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr><th>Variant</th><th>Ink</th><th>Supplier cost</th><th>Shipping est.</th><th>Floor</th><th>Suggested</th><th>Price ({currency})</th><th>Your price</th></tr>
                </thead>
                <tbody>
                  {selectedVariants.map((v) => {
                    const p = priceFor(v);
                    const tone = toneChoice === "auto" ? autoToneForShirt(v.color, v.colorHex) : toneChoice;
                    return (
                      <tr key={v.supplierVid}>
                        <td>{v.color} / {v.size}{v.stock <= 0 ? " (out of stock)" : ""}</td>
                        <td>{tone}</td>
                        <td>{money(v.costCents, currency)}</td>
                        <td>{money(v.shippingCents, currency)}</td>
                        <td>{money(v.floorCents, currency)}</td>
                        <td>{money(v.suggestedCents, currency)}</td>
                        <td>{money(p.cents, currency)}{p.clamped ? " (raised to floor)" : ""}</td>
                        <td>
                          <input
                            type="number"
                            step="0.01"
                            min={(v.floorCents / 100).toFixed(2)}
                            value={variantPrices[v.supplierVid] ?? ""}
                            placeholder={(p.cents / 100).toFixed(2)}
                            onChange={(e) => setVariantPrices({ ...variantPrices, [v.supplierVid]: e.target.value })}
                            onBlur={(e) => {
                              const n = Number(e.target.value);
                              if (e.target.value.trim() !== "" && Number.isFinite(n) && Math.round(n * 100) < v.floorCents) {
                                setVariantPrices({ ...variantPrices, [v.supplierVid]: (v.floorCents / 100).toFixed(2) });
                              }
                            }}
                            style={{ width: 90 }}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {!selectedVariants.length ? <p className="notice">Choose at least one colour and one size.</p> : null}
          </section>

          <section className="panel stack">
            <h2>7. Publish</h2>
            <label>Product title <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={designId ? `${designs.find((d) => d.id === designId)?.title} T-shirt` : blank.title} /></label>
            <label>
              Status
              <select value={status} onChange={(e) => setStatus(e.target.value as "draft" | "active")}>
                <option value="draft">Draft (hidden from the shop)</option>
                <option value="active">Active (live on the shop)</option>
              </select>
            </label>
            <button className="btn" type="button" onClick={() => void publish()} disabled={busy === "publish" || !selectedVariants.length}>
              {busy === "publish" ? "Publishing…" : "Publish T-shirt"}
            </button>
            {published ? (
              <p className="notice">
                Created <Link href={`/admin/products/${published.id}`}>{published.title}</Link> as {published.status} with {published.variants} variants.
                {published.warnings.length ? <> {published.warnings.join(" ")}</> : null}
              </p>
            ) : null}
          </section>
        </>
      ) : null}

      <style>{`
        .studio-row { display: flex; flex-wrap: wrap; gap: 16px; align-items: end; }
        .studio-row label { flex: 1 1 240px; }
        .studio-blanks, .studio-gallery { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 12px; }
        .studio-blank, .studio-design { display: flex; flex-direction: column; gap: 4px; align-items: center; text-align: center; background: #161411; color: #f3ecdf; border: 1.5px solid #3a332c; border-radius: 8px; padding: 8px; cursor: pointer; }
        .studio-blank.on, .studio-design.on { border-color: #d8431a; box-shadow: inset 0 0 0 1px #d8431a; }
        .studio-blank img { width: 100%; aspect-ratio: 1; object-fit: contain; background: #fff; border-radius: 4px; }
        .studio-design img { width: 100%; aspect-ratio: 5 / 6; object-fit: contain; }
        .studio-design span, .studio-blank span { font-weight: 600; font-size: 0.9rem; }
        .studio-design small, .studio-blank small { opacity: 0.75; }
        .studio-design span, .studio-design small { background: #161411cc; padding: 0 4px; border-radius: 3px; }
        .studio-swatch { display: inline-block; width: 12px; height: 12px; border-radius: 50%; border: 1px solid #ffffff66; vertical-align: middle; }
        .studio-preview svg { width: min(100%, 420px); background: #2a2520; border-radius: 8px; }
        .studio-mockups { display: flex; flex-wrap: wrap; gap: 12px; }
        .studio-mockups img { width: 180px; border-radius: 6px; background: #fff; }
        .studio table { width: 100%; border-collapse: collapse; }
        .studio th, .studio td { text-align: left; padding: 6px 8px; border-bottom: 1px solid #3a332c; }
      `}</style>
    </div>
  );
}
