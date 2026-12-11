import { describe, expect, it } from "vitest";
import { screenCopy } from "./screen";

describe("screenCopy", () => {
  it("allows a factual description", () => {
    expect(
      screenCopy(
        "Matte stoneware dripper sized for a 02 filter. Options: Natural, Speckled. Ships to US, CA, and GB.",
      ),
    ).toEqual({ ok: true });
  });

  it("blocks superlatives, medical claims, fake reviews, and fake urgency", () => {
    expect(screenCopy("The best kettle on the market").ok).toBe(false);
    expect(screenCopy("This pad cures insomnia").ok).toBe(false);
    expect(screenCopy("Rated 5 stars by customers").ok).toBe(false);
    expect(screenCopy("Act now, only 2 left").ok).toBe(false);
    expect(screenCopy("The best kettle cures pain and customers love it").ok).toBe(false);
  });

  it("does not treat ordinary words as claims", () => {
    expect(screenCopy("A healthy linen towel with a secure hem.").ok).toBe(true);
  });
});
