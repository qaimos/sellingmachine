import { escapeXml } from "@/lib/feed/google";

export const dynamic = "force-dynamic";

const PAPERS = ["#f4efe6", "#f3f6f1", "#f7f4ee", "#f8f1ea"];
const INKS = ["#1c1915", "#1c2b24", "#16181d", "#241812"];
const ACCENTS = ["#9a4a2a", "#2f5d46", "#1f4b99", "#c2410c"];

function hue(seed: string): number {
  return [...seed].reduce((sum, char) => sum + char.charCodeAt(0), 0) % PAPERS.length;
}

export async function GET(_request: Request, context: { params: Promise<{ seed: string }> }) {
  const { seed } = await context.params;
  const label = (seed || "draft").replace(/[^a-z0-9-]/gi, "").replace(/-/g, " ").slice(0, 42) || "Draft";
  const index = hue(seed || "draft");
  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800" role="img" aria-label="Draft placeholder">
  <rect width="800" height="800" fill="${PAPERS[index]}"/>
  <rect x="64" y="64" width="672" height="672" fill="none" stroke="${ACCENTS[index]}" stroke-width="10"/>
  <circle cx="400" cy="300" r="92" fill="${ACCENTS[index]}"/>
  <text x="400" y="470" text-anchor="middle" font-family="Georgia, serif" font-size="42" fill="${INKS[index]}">Draft</text>
  <text x="400" y="530" text-anchor="middle" font-family="Georgia, serif" font-size="28" fill="${INKS[index]}">${escapeXml(label)}</text>
</svg>`;
  return new Response(svg, {
    headers: {
      "content-type": "image/svg+xml; charset=utf-8",
      "cache-control": "public, max-age=86400",
      "x-content-type-options": "nosniff",
    },
  });
}
