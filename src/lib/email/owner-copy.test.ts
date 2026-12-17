import { afterEach, describe, expect, it } from "vitest";
import { ownerBcc, ownerCopyAddress } from "./owner-copy";

const saved = { a: process.env.OWNER_BCC_EMAIL, b: process.env.SELLINGMACHINE_FORWARD_TO };
afterEach(() => {
  if (saved.a === undefined) delete process.env.OWNER_BCC_EMAIL; else process.env.OWNER_BCC_EMAIL = saved.a;
  if (saved.b === undefined) delete process.env.SELLINGMACHINE_FORWARD_TO; else process.env.SELLINGMACHINE_FORWARD_TO = saved.b;
});

describe("owner copy", () => {
  it("BCCs the owner for @weeklyhomesupply.com senders when configured", () => {
    process.env.OWNER_BCC_EMAIL = "Owner@Example.com";
    expect(ownerBcc("SellingMachine <sellingmachine@weeklyhomesupply.com>")).toEqual(["owner@example.com"]);
    expect(ownerBcc("shop@example.org")).toBeUndefined();
  });
  it("does not duplicate an existing BCC", () => {
    process.env.OWNER_BCC_EMAIL = "owner@example.com";
    expect(ownerBcc("forward@weeklyhomesupply.com", ["Owner@example.com"])).toEqual(["Owner@example.com"]);
  });
  it("adds nothing when no owner address is configured", () => {
    delete process.env.OWNER_BCC_EMAIL;
    delete process.env.SELLINGMACHINE_FORWARD_TO;
    expect(ownerCopyAddress()).toBe("");
    expect(ownerBcc("sellingmachine@weeklyhomesupply.com")).toBeUndefined();
  });
});
