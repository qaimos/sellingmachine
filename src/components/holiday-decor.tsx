/**
 * Holiday decor (falling snow + Santa hats).
 *
 * Toggle: set HOLIDAY_DECOR_ENABLED to false (or set env HOLIDAY_DECOR=off)
 * after the holidays to remove every festive touch in one place.
 * Purely visual: no prices, shipping, checkout, discounts or feeds are affected.
 */
export const HOLIDAY_DECOR_ENABLED = true;

export function holidayDecorOn(): boolean {
  if (process.env.HOLIDAY_DECOR === "off") return false;
  return HOLIDAY_DECOR_ENABLED;
}

const FLAKES = Array.from({ length: 28 }, (_, i) => {
  // Deterministic pseudo-random layout so server and client render identically.
  const r = (n: number) => ((Math.sin(i * 12.9898 + n * 78.233) * 43758.5453) % 1 + 1) % 1;
  return {
    left: (r(1) * 100).toFixed(2),
    size: (8 + r(2) * 12).toFixed(1),
    duration: (11 + r(3) * 12).toFixed(1),
    delay: (-r(4) * 24).toFixed(1),
    drift: ((r(5) - 0.5) * 80).toFixed(0),
    opacity: (0.45 + r(6) * 0.35).toFixed(2),
  };
});

export function Snowfall() {
  if (!holidayDecorOn()) return null;
  return (
    <div className="holiday-snow" aria-hidden="true">
      {FLAKES.map((f, i) => (
        <span
          key={i}
          className="holiday-flake"
          style={{
            left: `${f.left}%`,
            fontSize: `${f.size}px`,
            animationDuration: `${f.duration}s`,
            animationDelay: `${f.delay}s`,
            opacity: f.opacity,
            ["--drift" as string]: `${f.drift}px`,
          }}
        >
          ❄
        </span>
      ))}
    </div>
  );
}

export function SantaHat({ className = "" }: { className?: string }) {
  if (!holidayDecorOn()) return null;
  return (
    <svg
      className={`santa-hat ${className}`.trim()}
      viewBox="0 0 64 48"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M8 38 C9 22 18 6 36 5 C50 4 58 14 58 30 L58 38 Z"
        fill="#d62828"
        stroke="#a4161a"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path d="M16 30 C20 20 26 13 35 11" fill="none" stroke="#ffffff" strokeOpacity="0.35" strokeWidth="2.5" strokeLinecap="round" />
      <rect x="3" y="33" width="58" height="11" rx="5.5" fill="#ffffff" stroke="#d9d9d9" strokeWidth="1.2" />
      <circle cx="58" cy="33" r="6.5" fill="#ffffff" stroke="#d9d9d9" strokeWidth="1.2" />
    </svg>
  );
}
