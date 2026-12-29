// Generates the T-shirt studio's prebuilt designs: SVG sources + print-ready transparent PNGs.
// Run: node scripts/make-studio-designs.mjs
// All artwork is original geometry and typography drawn here; fonts are open-licensed (OFL) system fonts.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const W = 4500;
const H = 5400;
const OUT = path.resolve("public/studio/designs");

const TONES = {
  // "dark" ink is for light shirts; "light" ink is for dark shirts.
  dark: { ink: "#1d1b18", accent: "#d8431a", accent2: "#1f6f6a", accent3: "#e0a020", soft: "#8a4b2a" },
  light: { ink: "#f7f1e3", accent: "#ff7a4d", accent2: "#6fd3c7", accent3: "#ffd166", soft: "#f2b48a" },
};

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const text = (x, y, s, o = {}) =>
  '<text x="' + x + '" y="' + y + '" text-anchor="' + (o.anchor || "middle") + '" font-family="' + (o.font || "Anton") +
  '" font-size="' + (o.size || 600) + '" fill="' + o.fill + '"' +
  (o.spacing ? ' letter-spacing="' + o.spacing + '"' : "") +
  (o.weight ? ' font-weight="' + o.weight + '"' : "") +
  (o.stroke ? ' stroke="' + o.stroke + '" stroke-width="' + (o.sw || 20) + '" paint-order="stroke"' : "") +
  ">" + esc(s) + "</text>";

function star(cx, cy, r, fill, points = 5) {
  const pts = [];
  for (let i = 0; i < points * 2; i++) {
    const rr = i % 2 === 0 ? r : r * 0.42;
    const a = -Math.PI / 2 + (i * Math.PI) / points;
    pts.push((cx + rr * Math.cos(a)).toFixed(1) + "," + (cy + rr * Math.sin(a)).toFixed(1));
  }
  return '<polygon points="' + pts.join(" ") + '" fill="' + fill + '"/>';
}

function rays(cx, cy, r1, r2, count, fill, width = 0.5) {
  let out = "";
  for (let i = 0; i < count; i++) {
    const a = (i * 2 * Math.PI) / count;
    const spread = (Math.PI / count) * width;
    const p = (r, ang) => (cx + r * Math.cos(ang)).toFixed(1) + "," + (cy + r * Math.sin(ang)).toFixed(1);
    out += '<polygon points="' + p(r1, a - spread) + " " + p(r2, a) + " " + p(r1, a + spread) + '" fill="' + fill + '"/>';
  }
  return out;
}

function stripes(cx, cy, r, colors, gap = 0.18) {
  // Horizontal retro stripes clipped to a circle, lower half.
  let out = '<clipPath id="circ"><circle cx="' + cx + '" cy="' + cy + '" r="' + r + '"/></clipPath><g clip-path="url(#circ)">';
  const n = colors.length;
  const band = (r * 1.05) / n;
  colors.forEach((c, i) => {
    const y = cy - r * 0.05 + i * band;
    out += '<rect x="' + (cx - r) + '" y="' + y.toFixed(1) + '" width="' + 2 * r + '" height="' + (band * (1 - gap)).toFixed(1) + '" fill="' + c + '"/>';
  });
  return out + "</g>";
}

const designs = [
  {
    id: "good-vibes-only",
    title: "Good Vibes Only",
    style: "Retro typography",
    draw: (t) =>
      rays(W / 2, 1900, 1250, 1750, 24, t.accent3, 0.35) +
      '<circle cx="' + W / 2 + '" cy="1900" r="1200" fill="none" stroke="' + t.ink + '" stroke-width="60"/>' +
      text(W / 2, 1750, "GOOD", { font: "Alfa Slab One", size: 820, fill: t.ink }) +
      text(W / 2, 2500, "VIBES", { font: "Pacifico", size: 760, fill: t.accent }) +
      text(W / 2, 3050, "ONLY", { font: "Alfa Slab One", size: 620, fill: t.ink, spacing: 60 }) +
      star(700, 3900, 180, t.accent2) + star(3800, 3900, 180, t.accent2) +
      text(W / 2, 4050, "EST. EVERY DAY", { font: "Bebas Neue", size: 300, fill: t.ink, spacing: 80 }),
  },
  {
    id: "stay-wild",
    title: "Stay Wild",
    style: "Line illustration",
    draw: (t) => {
      const peaks =
        '<path d="M400 3300 L1500 1500 L2050 2300 L2700 1200 L4100 3300 Z" fill="none" stroke="' + t.ink + '" stroke-width="70" stroke-linejoin="round"/>' +
        '<path d="M1180 2020 L1500 1500 L1810 2010 L1660 1900 L1500 2060 L1350 1900 Z" fill="' + t.ink + '"/>' +
        '<path d="M2420 1660 L2700 1200 L2980 1660 L2840 1560 L2700 1700 L2560 1560 Z" fill="' + t.ink + '"/>' +
        '<circle cx="3450" cy="1150" r="330" fill="' + t.accent3 + '"/>' +
        '<path d="M400 3500 Q1150 3300 1900 3500 T3400 3500 T4900 3500" fill="none" stroke="' + t.accent2 + '" stroke-width="60"/>';
      return peaks +
        text(W / 2, 4400, "STAY WILD", { font: "Bebas Neue", size: 900, fill: t.ink, spacing: 60 }) +
        text(W / 2, 4800, "go where you feel most alive", { font: "Caveat", size: 300, fill: t.accent });
    },
  },
  {
    id: "coffee-first",
    title: "Coffee First",
    style: "Simple illustration",
    draw: (t) =>
      '<path d="M1300 2100 H3100 V3000 Q3100 3600 2500 3600 H1900 Q1300 3600 1300 3000 Z" fill="' + t.accent + '" stroke="' + t.ink + '" stroke-width="60" stroke-linejoin="round"/>' +
      '<path d="M3100 2350 H3350 Q3700 2350 3700 2700 Q3700 3050 3350 3050 H3100" fill="none" stroke="' + t.ink + '" stroke-width="70"/>' +
      '<path d="M1800 1900 q-150 -250 0 -500 q150 -250 0 -500" fill="none" stroke="' + t.ink + '" stroke-width="60" stroke-linecap="round"/>' +
      '<path d="M2200 1900 q-150 -250 0 -500 q150 -250 0 -500" fill="none" stroke="' + t.ink + '" stroke-width="60" stroke-linecap="round"/>' +
      '<path d="M2600 1900 q-150 -250 0 -500 q150 -250 0 -500" fill="none" stroke="' + t.ink + '" stroke-width="60" stroke-linecap="round"/>' +
      '<ellipse cx="2200" cy="3800" rx="1300" ry="140" fill="none" stroke="' + t.ink + '" stroke-width="60"/>' +
      text(W / 2, 4700, "COFFEE FIRST", { font: "Righteous", size: 620, fill: t.ink, spacing: 20 }),
  },
  {
    id: "retro-sunset",
    title: "Retro Sunset",
    style: "Retro geometric",
    draw: (t) =>
      '<path d="M' + (W / 2 - 1500) + ' 2300 A1500 1500 0 0 1 ' + (W / 2 + 1500) + ' 2300 Z" fill="' + t.accent3 + '"/>' +
      stripes(W / 2, 2300, 1500, [t.accent3, t.accent, t.soft, t.accent2, t.ink], 0.22) +
      '<circle cx="' + W / 2 + '" cy="2300" r="1500" fill="none" stroke="' + t.ink + '" stroke-width="50"/>' +
      '<path d="M300 4100 L1300 3200 L1900 3800 L2700 3000 L4200 4100" fill="none" stroke="' + t.ink + '" stroke-width="70" stroke-linejoin="round"/>' +
      text(W / 2, 4900, "CHASING SUNSETS", { font: "Monoton", size: 420, fill: t.ink, spacing: 10 }),
  },
  {
    id: "plant-lover",
    title: "Plant Lover",
    style: "Simple illustration",
    draw: (t) => {
      let leaves = "";
      for (let i = 0; i < 5; i++) {
        const y = 2900 - i * 380;
        const len = 900 - i * 90;
        leaves += '<path d="M2250 ' + y + ' Q' + (2250 - len) + " " + (y - 120) + " " + (2250 - len - 200) + " " + (y - 520) + " Q" + (2250 - len + 200) + " " + (y - 420) + " 2250 " + y + ' Z" fill="' + t.accent2 + '" stroke="' + t.ink + '" stroke-width="40"/>';
        leaves += '<path d="M2250 ' + (y - 160) + ' Q' + (2250 + len) + " " + (y - 280) + " " + (2250 + len + 200) + " " + (y - 680) + " Q" + (2250 + len - 200) + " " + (y - 580) + " 2250 " + (y - 160) + ' Z" fill="' + t.accent2 + '" stroke="' + t.ink + '" stroke-width="40"/>';
      }
      return '<path d="M2250 3100 V1100" stroke="' + t.ink + '" stroke-width="60"/>' + leaves +
        '<path d="M1500 3100 H3000 L2800 3900 H1700 Z" fill="' + t.accent + '" stroke="' + t.ink + '" stroke-width="60" stroke-linejoin="round"/>' +
        text(W / 2, 4800, "PLANT LOVER", { font: "Fredoka", weight: 700, size: 640, fill: t.ink, spacing: 20 });
    },
  },
  {
    id: "adventure-awaits",
    title: "Adventure Awaits",
    style: "Geometric",
    draw: (t) => {
      const cx = W / 2, cy = 2200, r = 1300;
      let ticks = "";
      for (let i = 0; i < 32; i++) {
        const a = (i * Math.PI) / 16;
        const r1 = i % 4 === 0 ? r - 260 : r - 140;
        ticks += '<line x1="' + (cx + r1 * Math.cos(a)).toFixed(1) + '" y1="' + (cy + r1 * Math.sin(a)).toFixed(1) + '" x2="' + (cx + (r - 40) * Math.cos(a)).toFixed(1) + '" y2="' + (cy + (r - 40) * Math.sin(a)).toFixed(1) + '" stroke="' + t.ink + '" stroke-width="' + (i % 4 === 0 ? 50 : 24) + '"/>';
      }
      return '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="' + t.ink + '" stroke-width="70"/>' + ticks +
        '<polygon points="' + cx + "," + (cy - 900) + " " + (cx + 220) + "," + cy + " " + cx + "," + (cy + 900) + " " + (cx - 220) + "," + cy + '" fill="' + t.accent + '" stroke="' + t.ink + '" stroke-width="40"/>' +
        '<polygon points="' + (cx - 900) + "," + cy + " " + cx + "," + (cy - 220) + " " + (cx + 900) + "," + cy + " " + cx + "," + (cy + 220) + '" fill="' + t.accent3 + '" stroke="' + t.ink + '" stroke-width="40"/>' +
        '<circle cx="' + cx + '" cy="' + cy + '" r="110" fill="' + t.ink + '"/>' +
        text(cx, cy - r - 120, "N", { font: "Bebas Neue", size: 360, fill: t.ink }) +
        text(W / 2, 4400, "ADVENTURE", { font: "Oswald", weight: 700, size: 760, fill: t.ink, spacing: 40 }) +
        text(W / 2, 4950, "AWAITS", { font: "Oswald", weight: 500, size: 460, fill: t.accent, spacing: 160 });
    },
  },
  {
    id: "ocean-dreams",
    title: "Ocean Dreams",
    style: "Line illustration",
    draw: (t) => {
      let waves = "";
      for (let i = 0; i < 6; i++) {
        const y = 1500 + i * 330;
        const c = i % 2 ? t.accent2 : t.ink;
        waves += '<path d="M500 ' + y + " q300 -260 600 0 t600 0 t600 0 t600 0 t600 0 t600 0\" fill=\"none\" stroke=\"" + c + '" stroke-width="70" stroke-linecap="round"/>';
      }
      return '<circle cx="3300" cy="1050" r="380" fill="' + t.accent3 + '"/>' + waves +
        text(W / 2, 4400, "ocean", { font: "Lobster", size: 900, fill: t.accent }) +
        text(W / 2, 5000, "D R E A M S", { font: "Bebas Neue", size: 460, fill: t.ink, spacing: 60 });
    },
  },
  {
    id: "keep-going",
    title: "Keep Going",
    style: "Bold typography",
    draw: (t) =>
      '<rect x="350" y="1300" width="3800" height="2500" rx="80" fill="none" stroke="' + t.ink + '" stroke-width="80"/>' +
      text(W / 2, 2450, "KEEP", { font: "Anton", size: 1150, fill: t.ink, spacing: 30 }) +
      text(W / 2, 3600, "GOING", { font: "Anton", size: 1150, fill: t.accent, spacing: 30 }) +
      '<path d="M900 4300 H3300" stroke="' + t.ink + '" stroke-width="60"/>' +
      '<polygon points="3300,4150 3600,4300 3300,4450" fill="' + t.ink + '"/>' +
      text(W / 2, 4900, "one step at a time", { font: "Caveat", size: 340, fill: t.ink }),
  },
  {
    id: "night-owl",
    title: "Night Owl",
    style: "Geometric illustration",
    draw: (t) =>
      '<path d="M1200 3300 V2100 Q1200 1100 2250 1100 Q3300 1100 3300 2100 V3300 Q3300 3700 2250 3700 Q1200 3700 1200 3300 Z" fill="' + t.accent2 + '" stroke="' + t.ink + '" stroke-width="60"/>' +
      '<polygon points="1300,1500 1200,900 1800,1200" fill="' + t.accent2 + '" stroke="' + t.ink + '" stroke-width="60" stroke-linejoin="round"/>' +
      '<polygon points="3200,1500 3300,900 2700,1200" fill="' + t.accent2 + '" stroke="' + t.ink + '" stroke-width="60" stroke-linejoin="round"/>' +
      '<circle cx="1800" cy="2150" r="430" fill="' + t.accent3 + '" stroke="' + t.ink + '" stroke-width="50"/>' +
      '<circle cx="2700" cy="2150" r="430" fill="' + t.accent3 + '" stroke="' + t.ink + '" stroke-width="50"/>' +
      '<circle cx="1800" cy="2150" r="170" fill="' + t.ink + '"/>' +
      '<circle cx="2700" cy="2150" r="170" fill="' + t.ink + '"/>' +
      '<polygon points="2250,2450 2070,2750 2430,2750" fill="' + t.accent + '" stroke="' + t.ink + '" stroke-width="30"/>' +
      '<path d="M1700 3100 q275 200 550 0 q275 200 550 0" fill="none" stroke="' + t.ink + '" stroke-width="50"/>' +
      star(800, 900, 150, t.accent3) + star(3750, 1000, 120, t.accent3) + star(3600, 3400, 90, t.ink) +
      text(W / 2, 4700, "NIGHT OWL", { font: "Bungee", size: 620, fill: t.ink, spacing: 10 }),
  },
  {
    id: "bloom-where-planted",
    title: "Bloom Where You Are Planted",
    style: "Geometric floral",
    draw: (t) => {
      let petals = "";
      for (let i = 0; i < 10; i++) {
        const a = (i * 36 * Math.PI) / 180;
        const px = W / 2 + 720 * Math.cos(a);
        const py = 2100 + 720 * Math.sin(a);
        petals += '<ellipse cx="' + px.toFixed(1) + '" cy="' + py.toFixed(1) + '" rx="520" ry="260" transform="rotate(' + (i * 36) + " " + px.toFixed(1) + " " + py.toFixed(1) + ')" fill="' + (i % 2 ? t.accent : t.soft) + '" stroke="' + t.ink + '" stroke-width="36"/>';
      }
      return petals + '<circle cx="' + W / 2 + '" cy="2100" r="420" fill="' + t.accent3 + '" stroke="' + t.ink + '" stroke-width="50"/>' +
        text(W / 2, 4250, "BLOOM", { font: "Abril Fatface", size: 900, fill: t.ink }) +
        text(W / 2, 4750, "WHERE YOU ARE PLANTED", { font: "Bebas Neue", size: 380, fill: t.accent2, spacing: 50 });
    },
  },
  {
    id: "weekend-mode",
    title: "Weekend Mode",
    style: "Retro badge",
    draw: (t) =>
      rays(W / 2, 2400, 1500, 1850, 36, t.accent, 0.45) +
      '<circle cx="' + W / 2 + '" cy="2400" r="1500" fill="none" stroke="' + t.ink + '" stroke-width="70"/>' +
      '<circle cx="' + W / 2 + '" cy="2400" r="1320" fill="none" stroke="' + t.ink + '" stroke-width="30" stroke-dasharray="40 50"/>' +
      text(W / 2, 2250, "WEEKEND", { font: "Shrikhand", size: 760, fill: t.ink }) +
      text(W / 2, 3050, "MODE", { font: "Bungee Outline", size: 700, fill: t.accent2, stroke: t.ink, sw: 18 }) +
      star(1500, 3350, 110, t.accent3) + star(3000, 3350, 110, t.accent3) +
      text(W / 2, 3450, "ON", { font: "Bebas Neue", size: 380, fill: t.ink, spacing: 40 }),
  },
  {
    id: "less-rush-more-calm",
    title: "Less Rush, More Calm",
    style: "Minimal typography",
    draw: (t) =>
      '<path d="M2250 900 a900 900 0 1 0 900 900 a700 700 0 1 1 -900 -900 Z" fill="' + t.accent3 + '" stroke="' + t.ink + '" stroke-width="40"/>' +
      text(W / 2, 3000, "LESS RUSH", { font: "Cinzel", weight: 700, size: 620, fill: t.ink, spacing: 30 }) +
      '<path d="M1100 3250 H3400" stroke="' + t.accent + '" stroke-width="40"/>' +
      text(W / 2, 3950, "MORE CALM", { font: "Cinzel", weight: 700, size: 620, fill: t.ink, spacing: 30 }) +
      text(W / 2, 4500, "breathe · slow down · be here", { font: "Satisfy", size: 300, fill: t.accent2 }),
  },
];

await mkdir(OUT, { recursive: true });
const manifest = [];
for (const d of designs) {
  for (const tone of ["light", "dark"]) {
    const t = { ...TONES[tone], light: tone === "light" };
    const svg = '<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + " " + H + '">\n' + d.draw(t) + "\n</svg>\n";
    const base = d.id + "-" + tone;
    await writeFile(path.join(OUT, base + ".svg"), svg);
    await sharp(Buffer.from(svg), { density: 72 }).resize(W, H).png({ compressionLevel: 9, palette: true, colours: 64 }).toFile(path.join(OUT, base + ".png"));
  }
  manifest.push({ id: d.id, title: d.title, style: d.style });
}
await writeFile(path.join(OUT, "designs.json"), JSON.stringify(manifest, null, 2) + "\n");
console.log("wrote", designs.length * 2, "design files");
