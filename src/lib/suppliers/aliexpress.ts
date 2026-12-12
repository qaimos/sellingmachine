import type { SupplierAdapter } from "./adapter";

const NOT_READY = "AliExpress fulfillment is not implemented yet. Save the app key here, then extend this adapter without changing checkout.";

export function createAliExpressAdapter(): SupplierAdapter {
  return {
    id: "aliexpress",
    name: "AliExpress",
    async getProduct() {
      throw new Error(NOT_READY);
    },
    async getStockAndFreight() {
      throw new Error(NOT_READY);
    },
    async createOrder() {
      throw new Error(NOT_READY);
    },
    async getOrderStatus() {
      return { status: "not_implemented" };
    },
  };
}
