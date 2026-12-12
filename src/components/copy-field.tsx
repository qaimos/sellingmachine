"use client";

import { useState } from "react";

export function CopyField({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="copy-row">
      <span>
        <span className="kicker">{label}</span>
        <br />
        <code>{value}</code>
      </span>
      <button
        className="btn secondary"
        type="button"
        onClick={() => {
          void navigator.clipboard.writeText(value).then(() => setCopied(true)).catch(() => setCopied(false));
        }}
      >
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}
