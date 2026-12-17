import { Resend } from "resend";
import { ownerBcc } from "./owner-copy";

export type SendResult =
  | { skipped: true; reason: string }
  | { skipped: false; id?: string; error?: string };

export async function sendTransactional(input: {
  to: string;
  from: string;
  subject: string;
  html: string;
  text: string;
  idempotencyKey: string;
  replyTo?: string;
  apiKey?: string;
}): Promise<SendResult> {
  const apiKey = input.apiKey ?? process.env.RESEND_API_KEY;
  if (!apiKey) return { skipped: true, reason: "RESEND_API_KEY is not set" };
  if (!input.from) return { skipped: true, reason: "EMAIL_FROM is not set" };
  const resend = new Resend(apiKey);
  const { data, error } = await resend.emails.send(
    {
      from: input.from,
      to: [input.to],
      subject: input.subject,
      html: input.html,
      text: input.text,
      replyTo: input.replyTo,
      // Owner copy rule: mail sent from @weeklyhomesupply.com is BCC'd to the owner.
      bcc: ownerBcc(input.from),
    },
    { idempotencyKey: input.idempotencyKey },
  );
  if (error) return { skipped: false, error: error.message };
  return { skipped: false, id: data?.id };
}

export function fromAddress(storeName: string, env: NodeJS.ProcessEnv = process.env): string {
  const email = env.EMAIL_FROM || "";
  if (!email) return "";
  return `${storeName.replace(/[<>]/g, "")} <${email}>`;
}
