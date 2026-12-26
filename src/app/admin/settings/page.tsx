import { AdminFrame } from "@/components/admin-frame";
import { createApiKey, createStore, pushFeed, saveSettings } from "@/lib/admin/actions";
import { takeFlashedApiKey } from "@/lib/auth";
import { db } from "@/lib/db";
import { getAdminStore } from "@/lib/store/current";
import { ThemePicker } from "@/components/theme-picker";
import { readThemeChoiceId } from "@/lib/storefront/theme-store";

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ saved?: string; message?: string }> }) {
  const query = await searchParams;
  const store = await getAdminStore();
  const flashed = await takeFlashedApiKey();
  const keys = store ? await db().apiKey.findMany({ where: { storeId: store.id }, orderBy: { createdAt: "desc" } }) : [];
  if (!store) return <AdminFrame><p>Create a store first.</p></AdminFrame>;
  return (
    <AdminFrame>
      <h1>Settings</h1>
      {query.saved ? <p>Saved.</p> : null}
      {query.message ? <p className="notice">{query.message}</p> : null}
      {flashed ? <p className="notice">New API key, shown once: <code>{flashed}</code></p> : null}
      <ThemePicker
        current={await readThemeChoiceId(store.id)}
        colours={{ background: store.themeBackground, ink: store.themeInk, accent: store.themeAccent }}
      />
      <form action={saveSettings} className="stack panel">
        <label>Name <input name="name" defaultValue={store.name} /></label>
        <label>Tagline <input name="tagline" defaultValue={store.tagline} /></label>
        <label>Domain <input name="domain" defaultValue={store.domain} /></label>
        <label>Extra hosts, comma separated <input name="aliases" defaultValue={store.aliases} /></label>
        <label>Ship-to countries <input name="shipToCountries" defaultValue={store.shipToCountries} /></label>
        <label>Flat shipping cents <input name="shippingFlatCents" type="number" defaultValue={store.shippingFlatCents} /></label>
        <label>Free shipping threshold cents <input name="freeShippingThresholdCents" type="number" defaultValue={store.freeShippingThresholdCents ?? ""} /></label>
        <label>Support email <input name="supportEmail" defaultValue={store.supportEmail ?? ""} /></label>
        <label>Analytics tag id <input name="analyticsTagId" defaultValue={store.analyticsTagId ?? ""} /></label>
        <label>Background <input name="themeBackground" defaultValue={store.themeBackground} /></label>
        <label>Ink <input name="themeInk" defaultValue={store.themeInk} /></label>
        <label>Accent <input name="themeAccent" defaultValue={store.themeAccent} /></label>
        <label>Payment fee basis points <input name="paymentFeeBps" type="number" defaultValue={store.paymentFeeBps} /></label>
        <label>Fixed fee cents <input name="paymentFixedFeeCents" type="number" defaultValue={store.paymentFixedFeeCents} /></label>
        <label>Minimum profit cents <input name="minProfitCents" type="number" defaultValue={store.minProfitCents} /></label>
        <label>Retire after this many views with no sales <input name="retireAfterViews" type="number" defaultValue={store.retireAfterViews} /></label>
        <label><input type="checkbox" name="neverPriceBelowCost" defaultChecked={store.neverPriceBelowCost} /> Never price below cost + minimum profit</label>
        <label><input type="checkbox" name="requireApprovalForPrice" defaultChecked={store.requireApprovalForPrice} /> Queue price changes from admin API keys</label>
        <label><input type="checkbox" name="requireApprovalForAdSpend" defaultChecked={store.requireApprovalForAdSpend} /> Queue ad-spend changes from admin API keys</label>
        <label><input type="checkbox" name="blockAutomaticDiscounts" defaultChecked={store.blockAutomaticDiscounts} /> Block automatic discounts</label>
        <label><input type="checkbox" name="autoHideOutOfStock" defaultChecked={store.autoHideOutOfStock} /> Hide out-of-stock products</label>
        <label>Shipping policy <textarea name="policyShipping" defaultValue={store.policyShipping} /></label>
        <label>Returns policy <textarea name="policyReturns" defaultValue={store.policyReturns} /></label>
        <label>Privacy policy <textarea name="policyPrivacy" defaultValue={store.policyPrivacy} /></label>
        <label>Terms <textarea name="policyTerms" defaultValue={store.policyTerms} /></label>
        <button className="btn" type="submit">Save settings</button>
      </form>
      <form action={pushFeed}><button className="btn" type="submit">Push feed to Google Merchant</button></form>
      <h2>API keys</h2>
      <ul>{keys.map((key) => <li key={key.id}>{key.name} · {key.scope} · {key.prefix}…</li>)}</ul>
      <form action={createApiKey} className="stack panel">
        <label>Name <input name="name" placeholder="Laptop" /></label>
        <label>Scope
          <select name="scope" defaultValue="admin">
            <option value="admin">admin</option>
            <option value="owner">owner</option>
          </select>
        </label>
        <button className="btn" type="submit">Create key</button>
      </form>
      <h2>Another store</h2>
      <form action={createStore} className="stack panel">
        <label>Name <input name="name" required /></label>
        <label>Domain <input name="domain" required placeholder="shop.example.com" /></label>
        <label>Tagline <input name="tagline" /></label>
        <button className="btn" type="submit">Create store</button>
      </form>
    </AdminFrame>
  );
}
