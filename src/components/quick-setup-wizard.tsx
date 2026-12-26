"use client";

import { useMemo, useState, type FormEvent } from "react";
import { COUNTRIES } from "@/lib/quick-setup/countries";
import type { QuickPublicState } from "@/lib/quick-setup/config";
import { LOOKS } from "@/lib/quick-setup/presets";
import { PROVIDERS, type ProviderId } from "@/lib/quick-setup/providers";

const PHASES = ["Reading the brief", "Writing the shop", "Drafting policies", "Sketching sample products"];

type Step = "key" | "shop" | "work";

async function post(body: Record<string, unknown>): Promise<QuickPublicState & { ok: boolean; error?: string }> {
  const response = await fetch("/api/quick-setup", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const payload = (await response.json()) as QuickPublicState & { ok?: boolean; error?: string };
  if (!response.ok || payload.ok === false) {
    throw new Error(payload.error || "Quick setup could not finish that step.");
  }
  return { ...payload, ok: true };
}

export function QuickSetupWizard({ initial }: { initial: QuickPublicState }) {
  const [step, setStep] = useState<Step>(initial.configured ? "shop" : "key");
  const [provider, setProvider] = useState<ProviderId>(initial.provider ?? "openrouter");
  const [model, setModel] = useState(initial.model ?? "");
  const [apiKey, setApiKey] = useState("");
  const [configured, setConfigured] = useState(initial.configured);
  const [description, setDescription] = useState(initial.description);
  const [name, setName] = useState(initial.shopName);
  const [country, setCountry] = useState(initial.country || "US");
  const [currency, setCurrency] = useState(initial.currency || "USD");
  const [currencyTouched, setCurrencyTouched] = useState(false);
  const [look, setLook] = useState(initial.look || "linen");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState(0);
  const [generated, setGenerated] = useState(initial.generated);
  const [previewHref, setPreviewHref] = useState(initial.previewHref);
  const currencies = useMemo(() => [...new Set(COUNTRIES.map((item) => item.currency))], []);
  const providerInfo = PROVIDERS.find((item) => item.id === provider) ?? PROVIDERS[0]!;

  function pickCountry(code: string) {
    setCountry(code);
    if (!currencyTouched) {
      const match = COUNTRIES.find((item) => item.code === code);
      if (match) setCurrency(match.currency);
    }
  }

  async function saveKey(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await post({ action: "save-key", provider, apiKey, model: model || providerInfo.defaultModel });
      setConfigured(true);
      setApiKey("");
      setStep("shop");
      if (result.provider) setProvider(result.provider);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save that key.");
    } finally {
      setBusy(false);
    }
  }

  async function generate(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setStep("work");
    setPhase(0);
    const timer = window.setInterval(() => setPhase((current) => Math.min(current + 1, PHASES.length - 1)), 380);
    try {
      const result = await post({ action: "generate", description, name, country, currency, look });
      await new Promise((resolve) => window.setTimeout(resolve, 1500));
      setPhase(PHASES.length);
      setGenerated(true);
      setPreviewHref(result.previewHref);
      window.setTimeout(() => {
        if (result.previewHref) window.location.assign(result.previewHref);
      }, 450);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The shop could not be drafted.");
      setStep("shop");
    } finally {
      window.clearInterval(timer);
      setBusy(false);
    }
  }

  async function startOver() {
    setBusy(true);
    setError("");
    try {
      await post({ action: "reset" });
      setGenerated(false);
      setPreviewHref(null);
      setDescription("");
      setName("");
      setStep("shop");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not start over.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="qs">
      <div className="qs-bar">
        <a href="/admin">Admin</a>
        <span>About 2 minutes</span>
      </div>
      <div className="qs-layout">
        <ol className="qs-rail" aria-label="Steps">
          <li className={step === "key" ? "on" : configured ? "done" : ""}><span>01</span> Connect a model</li>
          <li className={step === "shop" || step === "work" ? "on" : ""}><span>02</span> Describe the shop</li>
          <li className={step === "work" ? "on" : ""}><span>03</span> Open the draft</li>
        </ol>
        <section className="qs-panel">
          {step === "key" ? (
            <form onSubmit={saveKey}>
              <p className="kicker">Quick setup</p>
              <h1>Bring your own model.</h1>
              <p className="lede">Paste a key you already pay for. It is checked with a short models request, then stored encrypted. It is not shown again.</p>
              <fieldset className="qs-providers">
                <legend className="sr">Provider</legend>
                {PROVIDERS.map((item) => (
                  <label key={item.id} className={provider === item.id ? "on" : ""}>
                    <input type="radio" name="provider" value={item.id} checked={provider === item.id} onChange={() => { setProvider(item.id); setModel(""); }} />
                    <strong>{item.label}</strong>
                    <small>{item.preferred ? "Preferred" : item.hint}</small>
                  </label>
                ))}
              </fieldset>
              <label>
                {providerInfo.label} API key
                <input value={apiKey} onChange={(event) => setApiKey(event.target.value)} type="password" autoComplete="off" required placeholder={configured ? "Paste a new key to replace the saved one" : "Paste your key"} />
              </label>
              <label>
                Model <span className="muted">optional</span>
                <input value={model} onChange={(event) => setModel(event.target.value)} placeholder={providerInfo.defaultModel} autoComplete="off" />
              </label>
              {error ? <p className="notice" role="alert">{error}</p> : null}
              <button className="btn primary" type="submit" disabled={busy}>{busy ? "Checking…" : "Check and save"}</button>
            </form>
          ) : null}
          {step === "shop" ? (
            <form onSubmit={generate}>
              <p className="kicker">Quick setup</p>
              <h1>What are you selling?</h1>
              <p className="lede">Four questions. The draft stays off the product feed until you set prices and publish.</p>
              {configured ? <p className="qs-saved">Key saved for {providerInfo.label}. It is not shown here. <button type="button" className="linkbtn" onClick={() => setStep("key")}>Use a different key</button></p> : null}
              <label>
                Describe the shop
                <textarea value={description} onChange={(event) => setDescription(event.target.value)} required minLength={8} maxLength={600} placeholder="Handmade candles for small apartments." />
              </label>
              <label>
                Shop name <span className="muted">optional</span>
                <input value={name} onChange={(event) => setName(event.target.value)} maxLength={80} placeholder="Leave blank and the model will suggest one" />
              </label>
              <div className="qs-split">
                <label>
                  Country
                  <select value={country} onChange={(event) => pickCountry(event.target.value)}>
                    {COUNTRIES.map((item) => <option key={item.code} value={item.code}>{item.name}</option>)}
                  </select>
                </label>
                <label>
                  Currency
                  <select value={currency} onChange={(event) => { setCurrencyTouched(true); setCurrency(event.target.value); }}>
                    {currencies.map((code) => <option key={code} value={code}>{code}</option>)}
                  </select>
                </label>
              </div>
              <fieldset className="qs-looks">
                <legend>Look and feel</legend>
                {LOOKS.map((item) => (
                  <button key={item.id} type="button" className={look === item.id ? "on" : ""} aria-pressed={look === item.id} onClick={() => setLook(item.id)}>
                    <span
                      className="swatch"
                      style={{
                        background: item.background,
                        color: item.ink,
                        borderColor: item.accent,
                        ...(item.displayFont ? { fontFamily: item.displayFont } : {}),
                        ...(item.radius ? { borderRadius: item.radius } : {}),
                      }}
                    >
                      {item.design ? <em aria-hidden="true" style={{ background: item.accent, borderRadius: item.buttonRadius }} /> : null}
                      <i style={{ background: item.accent }} />
                      Aa
                    </span>
                    <strong>{item.name}</strong>
                    <small>{item.note}</small>
                  </button>
                ))}
              </fieldset>
              {error ? <p className="notice" role="alert">{error}</p> : null}
              <div className="cta-row">
                <button className="btn primary" type="submit" disabled={busy || !configured}>{generated ? "Regenerate draft" : "Generate draft shop"}</button>
                {generated && previewHref ? <a className="btn ghost" href={previewHref}>View the current draft</a> : null}
                {generated ? <button className="btn ghost" type="button" onClick={startOver} disabled={busy}>Start over</button> : null}
              </div>
            </form>
          ) : null}
          {step === "work" ? (
            <div>
              <p className="kicker">Quick setup</p>
              <h1>Drafting the shop.</h1>
              <ol className="qs-progress" aria-live="polite">
                {PHASES.map((label, index) => (
                  <li key={label} className={phase > index ? "done" : phase === index ? "on" : ""}>{label}</li>
                ))}
              </ol>
              {error ? <p className="notice" role="alert">{error}</p> : null}
            </div>
          ) : null}
        </section>
      </div>
    </main>
  );
}
