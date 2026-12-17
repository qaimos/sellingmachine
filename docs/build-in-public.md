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

Status on 17 Dec 2026: the account exists. The avatar, banner, bio and pinned intro
post below were prepared but not yet applied to the profile.

### Bio

> Building SellingMachine in public: a free, MIT-licensed Next.js storefront engine that runs two live US shops. Progress, fixes and what we learn.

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
Build log, 12 Dec: moved our two live shops off Shopify and onto SellingMachine, our own Next.js storefront.

Added 301 redirects from the old Shopify product URLs so existing links and indexed pages still land on the right product.
```

Progress post 2:

```
Build log, 12 Dec: added a per-store module system with five first-party modules, including Google Merchant Center sync and social product feeds (Meta, TikTok, Pinterest).

Conversion rules are off by default, and saved secrets are never shown in admin.
```

Progress post 3:

```
Build log:
- 13 Dec: analytics events now record the visitor's country, with a country breakdown in admin analytics.
- 15 Dec: locked /setup and /api/setup to the local dev server.
- In progress: a Resend inbound forwarder and an owner BCC on outgoing mail.
```

Sources for the posts:

- 12 Dec move off Shopify: project history; commit 30d8931 "Add 301 redirects from legacy Shopify product URLs".
- Commit fbb7ee9 "Add a per-store module system and five first-party modules" (#1); feeds in `src/app/feeds/`.
- Commit 1948111 "Record visitor country on analytics events (#2)".
- Commit a07998f "Lock /setup and /api/setup to the local dev server".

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
