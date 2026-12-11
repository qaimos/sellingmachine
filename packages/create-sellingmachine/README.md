# create-sellingmachine

Scaffold a SellingMachine checkout.

```bash
npx create-sellingmachine my-store
```

On a terminal it asks for Stripe, CJ, Google, Resend, and AI keys, then copies the template and writes `.env`. In CI or scripts, pass `--yes` to copy `.env.example` to `.env` without prompts. `--template /path/to/sellingmachine` copies a local tree instead of the GitHub archive.

Publish (do this yourself):

```bash
npm run build -w create-sellingmachine
npm publish -w create-sellingmachine --access public
```
