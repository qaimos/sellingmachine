import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

const SKIP = new Set(["node_modules", ".git", ".next", "dist", "coverage", ".vercel"]);

export function scaffold(input: { targetDir: string; templateDir: string; envText?: string; force?: boolean }): { files: number } {
  if (existsSync(input.targetDir) && readdirSync(input.targetDir).length > 0 && !input.force) {
    throw new Error(`${input.targetDir} is not empty. Pass --force to copy into it.`);
  }
  mkdirSync(input.targetDir, { recursive: true });
  const files = copyTree(input.templateDir, input.targetDir);
  const envPath = path.join(input.targetDir, ".env");
  if (input.envText != null) {
    writeFileSync(envPath, input.envText.endsWith("\n") ? input.envText : `${input.envText}\n`);
  } else {
    const example = path.join(input.templateDir, ".env.example");
    if (existsSync(example)) writeFileSync(envPath, readFileSync(example));
  }
  return { files };
}

function copyTree(from: string, to: string): number {
  let count = 0;
  for (const entry of readdirSync(from)) {
    if (SKIP.has(entry) || entry === ".env" || entry === ".env.local") continue;
    const source = path.join(from, entry);
    const dest = path.join(to, entry);
    if (statSync(source).isDirectory()) {
      mkdirSync(dest, { recursive: true });
      count += copyTree(source, dest);
    } else {
      cpSync(source, dest);
      count += 1;
    }
  }
  return count;
}

export const PROMPTED_KEYS = [
  "DATABASE_URL",
  "STRIPE_SECRET_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "ADMIN_PASSWORD",
  "CRON_SECRET",
  "RESEND_API_KEY",
  "EMAIL_FROM",
  "AI_API_KEY",
  "CJ_API_KEY",
  "GOOGLE_MERCHANT_ID",
] as const;

export function fillEnvExample(example: string, values: Record<string, string>): string {
  return example
    .split("\n")
    .map((line) => {
      const match = line.match(/^([A-Z0-9_]+)=/);
      if (!match) return line;
      const key = match[1]!;
      if (!(key in values) || values[key] === "") return line;
      return `${key}=${values[key]}`;
    })
    .join("\n");
}
