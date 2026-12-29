import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createAliExpressClient, createAliExpressConnector, signAliExpressRequest } from "./aliexpress";

describe("AliExpress Dropshipping connector", () => {
  it("computes uppercase HMAC-SHA256 signatures for /sync and /rest OAuth paths", () => {
    const syncSig = signAliExpressRequest(
      { method: "aliexpress.ds.product.get", app_key: "12345", timestamp: "1700000000000", sign_method: "sha256" },
      "my-secret",
    );
    const expectedSync = createHmac("sha256", "my-secret")
      .update("app_key12345methodaliexpress.ds.product.getsign_methodsha256timestamp1700000000000", "utf8")
      .digest("hex")
      .toUpperCase();
    expect(syncSig).toBe(expectedSync);

    const authSig = signAliExpressRequest(
      { app_key: "12345", code: "abc", timestamp: "1700000000000", sign_method: "sha256" },
      "my-secret",
      "/auth/token/create",
    );
    const expectedAuth = createHmac("sha256", "my-secret")
      .update("/auth/token/createapp_key12345codeabcsign_methodsha256timestamp1700000000000", "utf8")
      .digest("hex")
      .toUpperCase();
    expect(authSig).toBe(expectedAuth);
  });

  it("creates and refreshes OAuth tokens via /rest/auth/token/*", async () => {
    const seen: { url: string; params: URLSearchParams }[] = [];
    const fetchImpl: typeof fetch = async (input, init) => {
      const params = new URLSearchParams(String(init?.body ?? ""));
      seen.push({ url: String(input), params });
      return json({ access_token: "ae-access-1", refresh_token: "ae-refresh-1", expires_in: 3600 });
    };
    const client = createAliExpressClient({
      appKey: "app-1",
      appSecret: "sec-1",
      fetchImpl,
      now: () => 1700000000000,
    });
    const created = await client.createToken("auth-code-9");
    expect(created.accessToken).toBe("ae-access-1");
    expect(seen[0].url).toBe("https://api-sg.aliexpress.com/rest/auth/token/create");
    expect(seen[0].params.get("sign_method")).toBe("sha256");
    expect(seen[0].params.get("sign")).toBe(
      signAliExpressRequest(
        { app_key: "app-1", code: "auth-code-9", sign_method: "sha256", timestamp: "1700000000000" },
        "sec-1",
        "/auth/token/create",
      ),
    );

    const refreshed = await client.refreshToken("ae-refresh-1");
    expect(refreshed.refreshToken).toBe("ae-refresh-1");
    expect(seen[1].url).toBe("https://api-sg.aliexpress.com/rest/auth/token/refresh");
  });

  it("searches, imports with landed freight cost, creates orders, and pulls tracking", async () => {
    const methods: string[] = [];
    const fetchImpl: typeof fetch = async (_input, init) => {
      const params = new URLSearchParams(String(init?.body ?? ""));
      const method = params.get("method") || "";
      methods.push(method);
      expect(params.get("sign_method")).toBe("sha256");
      expect(params.get("sign")).toBeTruthy();
      if (method === "aliexpress.ds.text.search") {
        return json({
          aliexpress_ds_text_search_response: {
            data: {
              products: {
                selection_search_product: [
                  { itemId: "1005001", title: "Ceramic Lamp", targetSalePrice: "12.50", itemMainPic: "https://img/1.jpg" },
                ],
              },
            },
          },
        });
      }
      if (method === "aliexpress.ds.product.get") {
        return json({
          aliexpress_ds_product_get_response: {
            result: {
              ae_item_base_info_dto: { product_id: 1005001, subject: "Ceramic Lamp", detail: "<p>Warm desk lamp</p>" },
              ae_multimedia_info_dto: { image_urls: "https://img/1.jpg;https://img/2.jpg" },
              package_info_dto: { gross_weight: "0.45" },
              ae_item_sku_info_dtos: {
                ae_item_sku_info_d_t_o: [
                  {
                    sku_id: "SKU-BLK",
                    offer_sale_price: "12.50",
                    sku_available_stock: 42,
                    ae_sku_property_dtos: {
                      ae_sku_property_d_t_o: [{ sku_property_name: "Color", sku_property_value: "Black" }],
                    },
                  },
                ],
              },
            },
          },
        });
      }
      if (method === "aliexpress.ds.freight.query") {
        return json({
          aliexpress_ds_freight_query_response: {
            result: {
              delivery_options: {
                delivery_option_d_t_o: [
                  { code: "CAINIAO_STANDARD", shipping_fee_cent: "3.20" },
                  { code: "DHL", shipping_fee_cent: "18.00" },
                ],
              },
            },
          },
        });
      }
      if (method === "aliexpress.ds.order.create") {
        const dto = JSON.parse(params.get("param_place_order_request4_open_api_d_t_o") || "{}");
        expect(dto.product_items[0].product_id).toBe(1005001);
        expect(dto.product_items[0].sku_attr).toBe("SKU-BLK");
        return json({
          aliexpress_ds_order_create_response: {
            result: { is_success: true, order_list: { number: [8192000123] } },
          },
        });
      }
      if (method === "aliexpress.trade.ds.order.get") {
        return json({
          aliexpress_trade_ds_order_get_response: {
            result: {
              order_status: "WAIT_BUYER_ACCEPT_GOODS",
              logistics_info_list: {
                aeop_order_logistics_info: [{ logistics_no: "LP00123456789", logistics_service: "Cainiao" }],
              },
            },
          },
        });
      }
      throw new Error(`Unexpected method ${method}`);
    };

    const connector = createAliExpressConnector();
    const ctx = {
      env: { ALIEXPRESS_APP_KEY: "app-1", ALIEXPRESS_APP_SECRET: "sec-1", ALIEXPRESS_ACCESS_TOKEN: "tok-1" },
      fetchImpl,
      shipToCountry: "US",
    };

    const hits = await connector.searchProducts!("lamp", ctx);
    expect(hits).toHaveLength(1);
    expect(hits[0].costCents).toBe(1250);

    const product = await connector.importProduct("1005001", ctx);
    expect(product.title).toBe("Ceramic Lamp");
    expect(product.shippingEstimateCents).toBe(320);
    expect(product.variants[0].externalVariantId).toBe("1005001:SKU-BLK");
    expect(product.variants[0].costCents).toBe(1250);
    expect(product.variants[0].landedCostCents).toBe(1570);
    expect(product.variants[0].weightGrams).toBe(450);

    const placed = await connector.pushOrder(
      {
        orderNumber: "SM-2001",
        email: "buyer@example.com",
        address: { name: "Ada Lovelace", line1: "1 Main St", city: "Austin", state: "TX", postalCode: "78701", countryCode: "US" },
        items: [{ supplierVid: "1005001:SKU-BLK", sku: "AE-1005001-SKU-BLK", quantity: 1 }],
      },
      ctx,
    );
    expect(placed.supplierOrderId).toBe("8192000123");

    const tracking = await connector.pullTracking("8192000123", ctx);
    expect(tracking).toEqual({ trackingNumber: "LP00123456789", carrier: "Cainiao" });
    expect(methods).toContain("aliexpress.ds.freight.query");
  });
});

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
}
