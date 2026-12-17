# Contributing to SellingMachine

Thanks for helping build SellingMachine, a free, open-source Shopify & Etsy alternative anyone, anywhere can run. Your shop, your data, your rules.

## Where to talk

- **Ideas and feature votes:** [GitHub Discussions](https://github.com/qaimos/sellingmachine/discussions), starting with [Vote for the next features](https://github.com/qaimos/sellingmachine/discussions/8). Please discuss bigger features there before writing code, so effort isn't wasted.
- **Questions:** the *Q&A* category in Discussions.
- **Chat:** join us on Discord in [Free SellingMachine](https://discord.gg/kbs4JVbTAv).
- **Bugs:** open a [bug report](https://github.com/qaimos/sellingmachine/issues/new?template=bug_report.yml).
- **Build in public:** [@SellingMachineX](https://x.com/SellingMachineX) on X.

Please follow our [Code of Conduct](CODE_OF_CONDUCT.md).

## Run it locally

Requirements: Node.js 20 or newer (CI uses 22), npm, and Docker (for local Postgres).

```bash
git clone https://github.com/qaimos/sellingmachine.git
cd sellingmachine
cp .env.example .env
docker compose up -d
npm install
npm run db:push
npm run db:seed
npm run dev
```

- Demo shop: http://localhost:3000
- Admin: http://localhost:3000/admin
- Quick setup (after admin sign-in): http://localhost:3000/admin/quick-setup

Every setting is listed in [.env.example](.env.example). Never commit `.env`, `.env.local`, API keys, passwords or database URLs.

## Before you open a pull request

Run the same checks CI runs:

```bash
npm test
npm run build
```

Add or update tests for behaviour you change. Keep changes focused; small pull requests are easier to review.

## Pull request flow

1. Search existing issues and Discussions first, and say what you plan to do in an issue or discussion for larger changes.
2. Fork the repo (or create a branch if you have write access).
3. Create a branch with a descriptive name, e.g. `feat/wishlist` or `fix/feed-availability`.
4. Make your change, add tests, and run `npm test` and `npm run build`.
5. Open a pull request against `main` describing what changed and why, and link the related issue or discussion.
6. A maintainer reviews it. Address review comments by pushing more commits to the same branch.
7. Once CI passes and the change is approved, a maintainer merges it.

## Project rules

- Don't commit secrets or personal data.
- Don't add fake reviews, fake urgency or claims that can't be verified to the storefront or docs.
- Features that change prices, create discounts or spend money must keep the owner in control and require approval.
- By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).

## Useful docs

- [README.md](README.md): overview and deploy
- [ARCHITECTURE.md](ARCHITECTURE.md): how the code is laid out
- [ROADMAP.md](ROADMAP.md): planned work
- [docs/quick-setup.md](docs/quick-setup.md): the quick setup wizard

Built by [qaimos.co.uk](https://qaimos.co.uk).
