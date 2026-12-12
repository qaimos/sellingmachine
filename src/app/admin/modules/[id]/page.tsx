import { notFound } from "next/navigation";
import { AdminFrame } from "@/components/admin-frame";
import { CopyField } from "@/components/copy-field";
import { db } from "@/lib/db";
import type { FeedVariant } from "@/lib/feed/google";
import { saveModuleForm, syncGoogleNow } from "@/lib/modules/actions";
import { analyticsConfigSchema } from "@/lib/modules/analytics/config";
import { conversionConfigSchema } from "@/lib/modules/conversion/config";
import { bundlesToField, tiersToField, upsellsToField } from "@/lib/modules/forms";
import { diagnoseMerchantFeed } from "@/lib/modules/google-merchant/diagnostics";
import { googleMerchantConfigSchema } from "@/lib/modules/google-merchant/config";
import { getModule } from "@/lib/modules/registry";
import { socialFeedsConfigSchema } from "@/lib/modules/social-feeds/config";
import { suppliersConfigSchema } from "@/lib/modules/suppliers/config";
import { getModuleSnapshot } from "@/lib/modules/state";
import { getAdminStore, shipTo } from "@/lib/store/current";

export default async function ModuleDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string; error?: string; message?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const definition = getModule(id);
  const store = await getAdminStore();
  if (!definition) notFound();
  if (!store) return <AdminFrame><p>Create a store first.</p></AdminFrame>;
  const snapshot = await getModuleSnapshot(store.id, id);
  if (!snapshot) notFound();
  const feedBase = `https://${store.domain}`;
  return (
    <AdminFrame>
      <p className="kicker">{definition.category}</p>
      <h1>{definition.name}</h1>
      <p>{definition.description}</p>
      {query.saved ? <p>Saved. Secret fields are not shown again.</p> : null}
      {query.error ? <p className="notice">{query.error}</p> : null}
      {query.message ? <p className="notice">{query.message}</p> : null}
      <section className="panel">
        <p>{snapshot.enabled ? "Enabled for this store." : "Disabled for this store."}</p>
        <p>Updated {snapshot.updatedAt ?? "never"}.</p>
        {snapshot.lastSyncAt ? <p>Last sync {snapshot.lastSyncAt}.</p> : <p>No sync recorded yet.</p>}
        {snapshot.lastStatus ? <pre>{snapshot.lastStatus}</pre> : null}
        {definition.hooks.routes.length ? (
          <ul>
            {definition.hooks.routes.map((route) => (
              <li key={route.path}><code>{route.method} {route.path}</code> — {route.description}</li>
            ))}
          </ul>
        ) : null}
        {definition.hooks.cron ? <p>Scheduled job <code>{definition.hooks.cron.path}</code>. {definition.hooks.cron.description}</p> : null}
      </section>
      {id === "google-merchant" ? <GoogleDetail storeId={store.id} domain={feedBase} store={store} snapshotConfig={snapshot.config} enabled={snapshot.enabled} secrets={snapshot.secretsConfigured} /> : null}
      {id === "social-feeds" ? <SocialDetail domain={feedBase} config={socialFeedsConfigSchema.parse(snapshot.config)} enabled={snapshot.enabled} /> : null}
      {id === "conversion" ? <ConversionDetail config={conversionConfigSchema.parse(snapshot.config)} enabled={snapshot.enabled} blocked={store.blockAutomaticDiscounts} /> : null}
      {id === "analytics-compliance" ? <AnalyticsDetail config={analyticsConfigSchema.parse(snapshot.config)} enabled={snapshot.enabled} /> : null}
      {id === "suppliers" ? <SuppliersDetail config={suppliersConfigSchema.parse(snapshot.config)} enabled={snapshot.enabled} secrets={snapshot.secretsConfigured} /> : null}
    </AdminFrame>
  );
}

async function GoogleDetail({
  storeId,
  domain,
  store,
  snapshotConfig,
  enabled,
  secrets,
}: {
  storeId: string;
  domain: string;
  store: { name: string; currency: string; shippingFlatCents: number; freeShippingThresholdCents: number | null; autoHideOutOfStock: boolean; shipToCountries: string };
  snapshotConfig: Record<string, unknown>;
  enabled: boolean;
  secrets: Record<string, boolean>;
}) {
  const config = googleMerchantConfigSchema.parse(snapshotConfig);
  const products = await db().product.findMany({
    where: { storeId },
    include: { variants: true, images: { orderBy: { position: "asc" } } },
  });
  const items: FeedVariant[] = products.flatMap((product) =>
    product.variants.map((variant) => ({
      sku: variant.sku,
      title: variant.title,
      productTitle: product.title,
      description: product.description,
      slug: product.slug,
      imageUrl: variant.imageUrl || product.images[0]?.url || "",
      priceCents: variant.priceCents,
      stock: variant.stock,
      brand: product.brand,
      gtin: variant.barcode || product.gtin,
      mpn: product.mpn || variant.sku,
      condition: product.condition,
      itemGroupId: product.id,
      status: product.status,
    })),
  );
  const report = diagnoseMerchantFeed(
    {
      name: store.name,
      currency: store.currency,
      shipTo: shipTo(store),
      shippingFlatCents: store.shippingFlatCents,
      freeShippingThresholdCents: store.freeShippingThresholdCents,
    },
    items,
    store.autoHideOutOfStock,
  );
  return (
    <>
      <CopyField label="Google XML feed" value={`${domain}/feeds/google.xml`} />
      <section className="panel">
        <p>{report.itemCount} live items.</p>
        <p>{report.shippingSummary}</p>
        <p>{report.missingIdentifier} missing GTIN and MPN. {report.missingImage} missing an image. {report.outOfStockOrHidden} out of stock or hidden.</p>
        {report.warnings.length ? (
          <ul>
            {report.warnings.slice(0, 12).map((warning) => (
              <li key={`${warning.sku}-${warning.code}`}>{warning.sku}: {warning.message}</li>
            ))}
          </ul>
        ) : <p>No catalog warnings on the items that can go into the feed.</p>}
      </section>
      <form action={saveModuleForm} className="stack panel">
        <input type="hidden" name="moduleId" value="google-merchant" />
        <label><input type="checkbox" name="enabled" defaultChecked={enabled} /> Enable Merchant Center sync</label>
        <label>Merchant Center id <input name="merchantId" defaultValue={config.merchantId} autoComplete="off" /></label>
        <label>Service account email <input name="serviceAccountEmail" defaultValue={config.serviceAccountEmail} autoComplete="off" /></label>
        <label>
          Service account private key
          <textarea name="serviceAccountPrivateKey" placeholder={secrets.serviceAccountPrivateKey ? "A private key is saved. Leave this blank to keep it." : "Paste a private key, or use the JSON field."} autoComplete="off" />
        </label>
        <label>
          Or service account JSON
          <textarea name="serviceAccountJson" placeholder="Paste JSON once. The key is stored and never shown again." autoComplete="off" />
        </label>
        <p className="kicker">Blank key fields keep the saved key. Environment fallbacks are GOOGLE_MERCHANT_ID, GOOGLE_SERVICE_ACCOUNT_EMAIL, and GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY.</p>
        <button className="btn" type="submit">Save</button>
      </form>
      <form action={syncGoogleNow}>
        <button className="btn" type="submit">Sync now</button>
      </form>
    </>
  );
}

function SocialDetail({ domain, config, enabled }: { domain: string; config: { pinterest: boolean; meta: boolean; tiktok: boolean }; enabled: boolean }) {
  return (
    <>
      <CopyField label="Pinterest" value={`${domain}/feeds/pinterest.xml`} />
      <CopyField label="Meta" value={`${domain}/feeds/meta.csv`} />
      <CopyField label="TikTok" value={`${domain}/feeds/tiktok.csv`} />
      <form action={saveModuleForm} className="stack panel">
        <input type="hidden" name="moduleId" value="social-feeds" />
        <label><input type="checkbox" name="enabled" defaultChecked={enabled} /> Enable social feeds</label>
        <label><input type="checkbox" name="pinterest" defaultChecked={config.pinterest} /> Pinterest</label>
        <label><input type="checkbox" name="meta" defaultChecked={config.meta} /> Meta</label>
        <label><input type="checkbox" name="tiktok" defaultChecked={config.tiktok} /> TikTok</label>
        <button className="btn" type="submit">Save</button>
      </form>
    </>
  );
}

function ConversionDetail({
  config,
  enabled,
  blocked,
}: {
  config: ReturnType<typeof conversionConfigSchema.parse>;
  enabled: boolean;
  blocked: boolean;
}) {
  return (
    <form action={saveModuleForm} className="stack panel">
      <input type="hidden" name="moduleId" value="conversion" />
      {blocked ? <p className="notice">This store blocks automatic discounts. These rules stay off at checkout until you turn that off in Settings.</p> : null}
      <p>Every rule below is off until its own checkbox is on. A price that would sell below cost is skipped, and the cart keeps the list price.</p>
      <label><input type="checkbox" name="enabled" defaultChecked={enabled} /> Enable the conversion module</label>
      <label><input type="checkbox" name="quantityBreaksEnabled" defaultChecked={config.quantityBreaks.enabled} /> Quantity breaks</label>
      <label>Tiers, quantity:percent <input name="tiers" defaultValue={tiersToField(config.quantityBreaks.tiers)} placeholder="2:10, 3:15" /></label>
      <label><input type="checkbox" name="bundlesEnabled" defaultChecked={config.bundles.enabled} /> Bundles</label>
      <label>Bundles, one per line: id|title|variant-a,variant-b|percent <textarea name="bundles" defaultValue={bundlesToField(config.bundles.offers)} /></label>
      <label><input type="checkbox" name="upsellsEnabled" defaultChecked={config.upsells.enabled} /> Cart upsells</label>
      <label>Upsells, one per line: id|variantId|headline|percent <textarea name="upsells" defaultValue={upsellsToField(config.upsells.offers)} /></label>
      <button className="btn" type="submit">Save</button>
    </form>
  );
}

function AnalyticsDetail({ config, enabled }: { config: ReturnType<typeof analyticsConfigSchema.parse>; enabled: boolean }) {
  return (
    <form action={saveModuleForm} className="stack panel">
      <input type="hidden" name="moduleId" value="analytics-compliance" />
      <label><input type="checkbox" name="enabled" defaultChecked={enabled} /> Enable consent and pixels</label>
      <label>GA4 measurement id <input name="ga4MeasurementId" defaultValue={config.ga4MeasurementId} placeholder="G-XXXX" /></label>
      <label>Meta pixel id <input name="metaPixelId" defaultValue={config.metaPixelId} /></label>
      <label>TikTok pixel id <input name="tiktokPixelId" defaultValue={config.tiktokPixelId} /></label>
      <label>Privacy policy link <input name="privacyPolicyPath" defaultValue={config.privacyPolicyPath} /></label>
      <label>Banner text <textarea name="bannerText" defaultValue={config.bannerText} /></label>
      <label><input type="checkbox" name="requireConsentForAnalytics" defaultChecked={config.requireConsentForAnalytics} /> Wait for consent before loading GA4</label>
      <p className="kicker">A blank GA4 id falls back to the store analytics tag, then ANALYTICS_TAG_ID. Meta and TikTok load only after Accept.</p>
      <button className="btn" type="submit">Save</button>
    </form>
  );
}

function SuppliersDetail({
  config,
  enabled,
  secrets,
}: {
  config: ReturnType<typeof suppliersConfigSchema.parse>;
  enabled: boolean;
  secrets: Record<string, boolean>;
}) {
  return (
    <form action={saveModuleForm} className="stack panel">
      <input type="hidden" name="moduleId" value="suppliers" />
      <p>CJ uses CJ_API_KEY from the environment{process.env.CJ_API_KEY ? " (set)" : " (not set)"} and CJ_PAY_TYPE {process.env.CJ_PAY_TYPE || "3"}.</p>
      <label><input type="checkbox" name="enabled" defaultChecked={enabled} /> Enable supplier settings</label>
      <label>
        Preferred adapter for new setup
        <select name="activeAdapter" defaultValue={config.activeAdapter}>
          <option value="cj">CJ Dropshipping</option>
          <option value="manual">Manual / local fulfillment</option>
          <option value="aliexpress">AliExpress</option>
        </select>
      </label>
      <label>Manual fulfillment email <input name="manualNotifyEmail" type="email" defaultValue={config.manualNotifyEmail} placeholder="Falls back to the store support email" /></label>
      <label>AliExpress app key <input name="aliexpressAppKey" defaultValue={config.aliexpressAppKey} autoComplete="off" /></label>
      <label>
        AliExpress app secret
        <input name="aliexpressAppSecret" type="password" placeholder={secrets.aliexpressAppSecret ? "A secret is saved. Leave blank to keep it." : ""} autoComplete="off" />
      </label>
      <p className="kicker">Orders still use the connector stored on the product. AliExpress can be configured here before its API calls are added.</p>
      <button className="btn" type="submit">Save</button>
    </form>
  );
}
