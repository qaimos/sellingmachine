import { describe, expect, it } from "vitest";
import { copyrightYears } from "./copyright-years";

describe("copyrightYears", () => {
  it("includes 2027 before the end of 2026", () => {
    expect(copyrightYears(new Date(2026, 11, 11), new Date(2026, 11, 29))).toBe("2026–2027");
  });
  it("falls back to 2026 without a store creation date", () => {
    expect(copyrightYears(null, new Date(2026, 11, 29))).toBe("2026–2027");
    expect(copyrightYears(undefined, new Date(2026, 11, 29))).toBe("2026–2027");
  });
  it("shows a single year when the start and end years match", () => {
    expect(copyrightYears(new Date(2027, 2, 1), new Date(2027, 5, 1))).toBe("2027");
  });
  it("keeps updating in later years", () => {
    expect(copyrightYears(new Date(2026, 11, 11), new Date(2028, 0, 1))).toBe("2026–2028");
  });
});
