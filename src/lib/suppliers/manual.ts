import type { AdapterContext, SupplierAdapter } from "./adapter";
import type { SupplierOrder } from "./types";

export type ManualNotice = {
  to: string;
  subject: string;
  text: string;
  html: string;
};

export function manualSupplierOrderId(orderNumber: string): string {
  const clean = orderNumber.replace(/[^\w-]/g, "").slice(0, 40) || "order";
  return `manual-${clean}`;
}

export function renderManualFulfillmentNotice(input: {
  storeName: string;
  orderNumber: string;
  customerEmail?: string;
  lines: { title: string; quantity: number; sku: string }[];
  addressLines: string[];
}): { subject: string; text: string; html: string } {
  const subject = `Order ${input.orderNumber} is ready for manual fulfillment`;
  const items = input.lines.map((line) => `${line.quantity} × ${line.title} (${line.sku})`).join("\n");
  const text = [
    subject,
    "",
    `Store: ${input.storeName}`,
    input.customerEmail ? `Customer: ${input.customerEmail}` : "",
    "",
    items,
    "",
    "Ship to:",
    ...input.addressLines,
  ].filter((line) => line !== undefined).join("\n");
  const html = `<p>${escapeHtml(subject)}</p><pre>${escapeHtml(text)}</pre>`;
  return { subject, text, html };
}

export function buildManualFulfillment(order: SupplierOrder, ctx: AdapterContext): {
  supplierOrderId: string;
  status: "ready_for_manual_fulfillment";
  notice: ManualNotice | null;
} {
  const supplierOrderId = manualSupplierOrderId(order.orderNumber);
  const notice = ctx.notifyEmail
    ? {
        to: ctx.notifyEmail,
        ...renderManualFulfillmentNotice({
          storeName: ctx.storeName || "Store",
          orderNumber: order.orderNumber,
          customerEmail: order.email,
          lines: order.items.map((item) => ({ title: item.title || item.sku, quantity: item.quantity, sku: item.sku })),
          addressLines: [order.address.name, order.address.line1, order.address.line2 || "", `${order.address.city} ${order.address.postalCode || ""}`, order.address.countryCode],
        }),
      }
    : null;
  return { supplierOrderId, status: "ready_for_manual_fulfillment", notice };
}

export function createManualAdapter(): SupplierAdapter {
  return {
    id: "manual",
    name: "Manual / local fulfillment",
    async getProduct() {
      throw new Error("Manual fulfillment does not import a supplier catalog. Create the product in admin.");
    },
    async getStockAndFreight() {
      return { stock: 0, freightCents: 0, warehouse: "Local" };
    },
    async createOrder(order, ctx) {
      const built = buildManualFulfillment(order, ctx);
      return { supplierOrderId: built.supplierOrderId, status: built.status };
    },
    async getOrderStatus(supplierOrderId) {
      return { status: supplierOrderId.startsWith("manual-") ? "ready_for_manual_fulfillment" : "unknown" };
    },
  };
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
