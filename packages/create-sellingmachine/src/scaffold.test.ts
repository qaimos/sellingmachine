import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fillEnvExample, scaffold } from "./scaffold.ts";

test("copies a template and writes prompted env values", () => {
  const root = mkdtempSync(path.join(tmpdir(), "sm-src-"));
  mkdirSync(path.join(root, "src"));
  writeFileSync(path.join(root, "src", "app.ts"), "export const app = 1;\n");
  writeFileSync(path.join(root, ".env.example"), "STRIPE_SECRET_KEY=\nADMIN_PASSWORD=\n");
  writeFileSync(path.join(root, ".env"), "SECRET=nope\n");
  const target = path.join(mkdtempSync(path.join(tmpdir(), "sm-dst-")), "store");
  const envText = fillEnvExample(readFileSync(path.join(root, ".env.example"), "utf8"), {
    STRIPE_SECRET_KEY: "sk_test_example",
    ADMIN_PASSWORD: "",
  });
  const result = scaffold({ targetDir: target, templateDir: root, envText });
  assert.equal(result.files, 2);
  assert.equal(readFileSync(path.join(target, "src", "app.ts"), "utf8"), "export const app = 1;\n");
  assert.equal(readFileSync(path.join(target, ".env"), "utf8"), "STRIPE_SECRET_KEY=sk_test_example\nADMIN_PASSWORD=\n");
  assert.equal(readFileSync(path.join(target, ".env"), "utf8").includes("SECRET=nope"), false);
});
