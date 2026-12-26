import { applyStorefrontTheme } from "@/lib/admin/actions";
import { DEFAULT_THEME_ID, FONT_STACKS, STOREFRONT_THEMES } from "@/lib/storefront/themes";

export function ThemePicker({
  current,
  colours,
}: {
  current: string;
  colours: { background: string; ink: string; accent: string };
}) {
  return (
    <form action={applyStorefrontTheme} className="panel theme-picker">
      <h2>Storefront design</h2>
      <p className="small">
        Choose a design, then apply it. A design sets the palette, heading and body fonts, and corner styling together.
        &ldquo;Store default&rdquo; keeps the original styling and restores the colours from before a design was applied.
      </p>
      <div className="theme-swatches" role="radiogroup" aria-label="Storefront design">
        <label className={current === DEFAULT_THEME_ID ? "on" : ""}>
          <input type="radio" name="theme" value={DEFAULT_THEME_ID} defaultChecked={current === DEFAULT_THEME_ID} />
          <span className="theme-swatch" style={{ background: colours.background, color: colours.ink, borderColor: colours.accent }}>
            <i style={{ background: colours.accent, borderRadius: 999 }} />
            Aa
          </span>
          <strong>Store default</strong>
          <small>The original styling and colours</small>
          {current === DEFAULT_THEME_ID ? <span className="theme-current">Current</span> : null}
        </label>
        {STOREFRONT_THEMES.map((theme) => (
          <label key={theme.id} className={current === theme.id ? "on" : ""}>
            <input type="radio" name="theme" value={theme.id} defaultChecked={current === theme.id} />
            <span
              className="theme-swatch"
              style={{
                background: theme.background,
                color: theme.ink,
                borderColor: theme.accent,
                borderRadius: theme.radius,
                fontFamily: FONT_STACKS[theme.display],
              }}
            >
              <i style={{ background: theme.accent, borderRadius: theme.buttonRadius }} />
              <b style={{ background: theme.ink, opacity: 0.18 }} />
              Aa
            </span>
            <strong>{theme.name}</strong>
            <small>{theme.note}</small>
            {current === theme.id ? <span className="theme-current">Current</span> : null}
          </label>
        ))}
      </div>
      <div>
        <button className="btn" type="submit">Apply design</button>
      </div>
    </form>
  );
}
