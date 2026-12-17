# SellingMachine: build in public

Context for anyone (human or coding agent, e.g. Cursor) picking up SellingMachine work.
Last updated 17 Dec 2026. This file contains no secrets, passwords, API keys or personal
email addresses. Private values live only in environment variables (Vercel) and the
owner's password vault.

## X account: @SellingMachineX

| Field | Value |
| --- | --- |
| Display name | SellingMachine |
| Handle | @SellingMachineX |
| X user id | 2133424410241716224 |
| Created | 17 Dec 2026 |
| Website | https://github.com/qaimos/sellingmachine |
| Location | (blank) |

Purpose: build-in-public progress posts about SellingMachine itself (features, fixes,
lessons). It is separate from the shop account, which promotes the two live shops.
The owner created the account on their phone, because X asked for a live face check
during sign-up.

Status on 17 Dec 2026: the profile is live. The avatar, banner, website and pinned
intro post (https://x.com/SellingMachineX/status/2133427597170430069) are all set.
The bio below is the current one.

## Positioning and post tone

- SellingMachine is a **free alternative to Shopify and Etsy**.
- It is **available globally**: anyone, anywhere can run it. It is not US-only.
  (The two live shops sell to the US, but the engine itself is not limited to one country.)
- Stress that **the merchant is always in control**: your own shop, your own data,
  your own rules.
- Post tone: a playful "shhh, don't tell your neighbour" secret-tip style.
- Use real repo facts only. No made-up metrics, numbers or claims.

### Bio

> Free, open-source Shopify & Etsy alternative anyone, anywhere can run. Your shop, your data, your rules: you're always in control. Built in public.

This is also the GitHub repo "About" description.

### Brand assets

In [`docs/brand/`](brand/):

- `avatar.png`: 400x400 profile picture (shopping-cart "SM" mark on navy).
- `banner.png`: 1500x500 header ("SellingMachine / Open storefront engine, built in public").
- `make.py`: regenerates both with Pillow (`python3 make.py` run inside `docs/brand/`; uses the Poppins fonts if present, otherwise DejaVu).

### Pinned intro post

```
Hi! This is the build-in-public account for SellingMachine, a free, open-source (MIT) storefront engine built with Next.js.

It already powers two live US shops, which moved off Shopify onto it on 12 Dec 2026.

We'll share progress and lessons here.
Code: https://github.com/qaimos/sellingmachine
```

### Progress posts

Progress post 1:

```
Shhh, don't tell your neighbour 🤫 On 12 Dec we moved two live shops off Shopify onto SellingMachine, our own free Next.js storefront. Old product links still work thanks to 301 redirects. Open source, use it in any country: github.com/qaimos/sellingmachine
```

Progress post 2:

```
Psst, keep this between us 🤫 SellingMachine now has per-store modules, including Google Merchant Center sync and product feeds for Meta, TikTok and Pinterest. No platform subscription: it's free and MIT-licensed. github.com/qaimos/sellingmachine
```

Progress post 3:

```
Quiet tip, don't spread it around 🤫 New this week in SellingMachine: visitor-country analytics, a locked-down setup page, and inbound email forwarding on the way. A free Shopify alternative anyone, anywhere can run. github.com/qaimos/sellingmachine
```

Sources for the posts:

- 12 Dec move off Shopify: project history; commit 30d8931 "Add 301 redirects from legacy Shopify product URLs".
- Commit fbb7ee9 "Add a per-store module system and five first-party modules" (#1); feeds in `src/app/feeds/`.
- Progress post 3: commit 1948111 "Record visitor country on analytics events (#2)" and commit a07998f "Lock /setup and /api/setup to the local dev server"; inbound email forwarding is the Resend work described below.

## Project email: sellingmachine@weeklyhomesupply.com

The project mailbox is `sellingmachine@weeklyhomesupply.com`, handled by
[Resend](https://resend.com).

- Resend domain: `weeklyhomesupply.com`, region eu-west-1, verified on 17 Dec 2026.
- DNS is managed at Hostinger. Records (confirmed live):

| Type | Name | Value | Priority |
| --- | --- | --- | --- |
| MX | @ | receive-euw1.forge.rmta.net | 10 |
| TXT | resend._domainkey | Resend DKIM public key (`p=...`) | |
| MX | send | feedback-smtp.eu-west-1.amazonses.com | 10 |
| TXT | send | v=spf1 include:amazonses.com ~all | |
| CNAME | rsend | send.forge.rmta.net | |

### Forwarding to the owner

Owner rule (17 Dec 2026): anything that comes in to, or goes out from,
`@weeklyhomesupply.com` should also reach the owner.

- **Incoming:** forwarded to the owner by the separate `bopmaker-mail-forwarder`
  Vercel project, which was extended to also cover `@weeklyhomesupply.com`. This is
  because the Resend plan allows only one webhook, and that forwarder already uses it.
  A test email to `sellingmachine@weeklyhomesupply.com` was forwarded successfully.
- **In-repo route:** [`src/app/api/resend/inbound/route.ts`](../src/app/api/resend/inbound/route.ts)
  does the same job (verifies the Resend webhook signature, forwards mail received at
  `*@weeklyhomesupply.com` to the owner, keeps attachments, sets Reply-To to the
  original sender, is idempotent, and guards against loops). It is **ready but
  inactive**: no webhook points to it while the single webhook is used by the
  bopmaker forwarder. To activate it, point a Resend `email.received` webhook at
  `https://<deployment>/api/resend/inbound` and set `RESEND_INBOUND_WEBHOOK_SECRET`.
- **Outgoing:** mail the app sends from an `@weeklyhomesupply.com` address is BCC'd
  to the owner. See [`src/lib/email/owner-copy.ts`](../src/lib/email/owner-copy.ts),
  used by `sendTransactional` in `src/lib/email/send.ts` and by
  `sendFromSellingMachine()`. Mail sent outside the app needs the BCC added by hand.

### Environment variables (values not in the repo)

| Variable | Used by | Notes |
| --- | --- | --- |
| `RESEND_API_KEY` | sending, inbound route | Already set in Vercel production. |
| `OWNER_BCC_EMAIL` | owner BCC, inbound route | The owner's address. Set in Vercel production. Not committed because this repo is public. |
| `SELLINGMACHINE_FORWARD_TO` | inbound route | Optional; fallback for `OWNER_BCC_EMAIL`. |
| `SELLINGMACHINE_FORWARD_FROM` | inbound route | Optional; default `SellingMachine Mail <forward@weeklyhomesupply.com>`. |
| `RESEND_INBOUND_WEBHOOK_SECRET` | inbound route | Signing secret of the webhook, once one points here. |
| `RESEND_INBOUND_API_KEY` | inbound route | Optional; falls back to `RESEND_API_KEY`. Needs permission to read received emails. |

If `OWNER_BCC_EMAIL` (and `SELLINGMACHINE_FORWARD_TO`) is unset, no BCC is added and
the inbound route answers 500 "not configured".
