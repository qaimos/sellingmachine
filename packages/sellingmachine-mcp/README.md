# sellingmachine-mcp

stdio bridge to a SellingMachine store's MCP endpoint (`/api/mcp`).

```bash
export SELLINGMACHINE_URL=https://your-store.example
export SELLINGMACHINE_API_KEY=sm_owner_...
npx sellingmachine-mcp
```

Cursor or Claude desktop config:

```json
{
  "mcpServers": {
    "sellingmachine": {
      "command": "npx",
      "args": ["-y", "sellingmachine-mcp"],
      "env": {
        "SELLINGMACHINE_URL": "https://your-store.example",
        "SELLINGMACHINE_API_KEY": "sm_owner_..."
      }
    }
  }
}
```

The package does not talk to the database. It forwards JSON-RPC to the store, so `configure_store`, `launch_checklist`, and the other store tools are the ones the deployment exposes. The store still enforces the price, spend, and discount guardrails.

Publish (do this yourself; this repo does not publish on your behalf):

```bash
npm run build -w sellingmachine-mcp
npm publish -w sellingmachine-mcp --access public
```
