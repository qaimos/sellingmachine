import { describe, expect, it } from "vitest";
import { showBuiltBy } from "./built-by";

describe("showBuiltBy", () => {
  it("shows the credit by default", () => {
    expect(showBuiltBy(undefined)).toBe(true);
    expect(showBuiltBy("")).toBe(true);
    expect(showBuiltBy("true")).toBe(true);
  });
  it("hides the credit for false, 0, off and no", () => {
    for (const v of ["false", "FALSE", " 0 ", "off", "no"]) expect(showBuiltBy(v)).toBe(false);
  });
});
