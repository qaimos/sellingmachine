#!/usr/bin/env node
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { fileURLToPath } from "node:url";
import { fillEnvExample, PROMPTED_KEYS, scaffold } from "./scaffold.js";

const args = process.argv.slice(2);
const yes = args.includes("--yes");
const force = args.includes("--force");
const target = args.find((arg) => !arg.startsWith("--")) || "sellingmachine";
const templateFlag = valueOf("--template");
const templateDir = templateFlag || (await bundledTemplate()) || (await downloadTemplate());

let envText: string | undefined;
const examplePath = path.join(templateDir, ".env.example");
if (!yes && input.isTTY && existsSync(examplePath)) {
  const rl = readline.createInterface({ input, output });
  const values: Record<string, string> = {};
  output.write("SellingMachine setup. Press enter to leave a key blank.\n");
  for (const key of PROMPTED_KEYS) {
    values[key] = (await rl.question(`${key}: `)).trim();
  }
  rl.close();
  envText = fillEnvExample(readFileSync(examplePath, "utf8"), values);
}

const result = scaffold({
  targetDir: path.resolve(target),
  templateDir,
  envText,
  force,
});
output.write(`Created ${result.files} files in ${path.resolve(target)}.\n`);
output.write("Next: edit .env, run npm install, npm run db:push, npm run db:seed, npm run dev.\n");

function valueOf(flag: string): string | undefined {
  const index = args.indexOf(flag);
  return index === -1 ? undefined : args[index + 1];
}

async function bundledTemplate(): Promise<string | undefined> {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidate = path.resolve(here, "../../..");
  if (existsSync(path.join(candidate, "prisma", "schema.prisma"))) return candidate;
  return undefined;
}

async function downloadTemplate(): Promise<string> {
  const { mkdtempSync, writeFileSync: write } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { execFileSync } = await import("node:child_process");
  const dir = mkdtempSync(path.join(tmpdir(), "sellingmachine-"));
  const archive = path.join(dir, "repo.tar.gz");
  const response = await fetch("https://codeload.github.com/qaimos/sellingmachine/tar.gz/refs/heads/main");
  if (!response.ok) {
    throw new Error(`Could not download the template (${response.status}). Pass --template /path/to/sellingmachine.`);
  }
  write(archive, Buffer.from(await response.arrayBuffer()));
  execFileSync("tar", ["-xzf", archive, "-C", dir]);
  const extracted = (await import("node:fs")).readdirSync(dir).find((entry) => entry.startsWith("sellingmachine"));
  if (!extracted) throw new Error("The GitHub archive did not contain the template.");
  return path.join(dir, extracted);
}
