import { orderProfitCents } from "../profit";
import { shouldHideForStock } from "../guardrails";
import { renderOrderConfirmation, renderShippingUpdate } from "../email/templates";
import { fromAddress, sendTransactional } from "../email/send";
import { buildManualFulfillment } from "../suppliers/manual";
import { suppliersConfigSchema } from "../modules/suppliers/config";
import { getModuleSnapshot } from "../modules/state";
import { supplierEnvForStore } from "../suppliers/context";
import { getConnector } from "../suppliers/registry";
import type { FulfillmentDeps, PaidSession } from "../stripe/fulfill";
import { db } from "../db";
import { shipTo } from "../store/current";
import { requestOrigin } from "../host";

export function prismaFulfillment(origin: string): FulfillmentDeps {
  return {
    async findOrder(id) {
      const order = await db().order.findUnique({ where: { id } });
      if (!order) return null;
      return { id: order.id, status: order.status, totalCents: order.totalCents };
    },
    async commitPaidOrder(snapshot, session) {
      return db().$transaction(async (tx) => {
        const order = await tx.order.findUnique({
          where: { id: snapshot.id },
          include: { items: true, store: true },
        });
        if (!order) throw new Error("Order not found.");
        if (order.status !== "pending" && order.status !== "failed" && order.status !== "abandoned") return { already: true };
        const warnings: string[] = [];
        for (const item of order.items) {
          if (!item.variantId) continue;
          const updated = await tx.variant.updateMany({
            where: { id: item.variantId, stock: { gte: item.quantity } },
            data: { stock: { decrement: item.quantity } },
          });
          if (updated.count === 0) {
            warnings.push(`Not enough local stock for ${item.sku}.`);
            continue;
          }
          const variant = await tx.variant.findUnique({
            where: { id: item.variantId },
            include: { product: { include: { variants: true } } },
          });
          if (!variant) continue;
          await tx.productMetric.upsert({
            where: { productId: variant.productId },
            update: { sales: { increment: item.quantity } },
            create: { productId: variant.productId, sales: item.quantity },
          });
          if (shouldHideForStock(variant.product.variants.map((row) => (row.id === variant.id ? variant.stock : row.stock)), order.store.autoHideOutOfStock, variant.product.status)) {
            await tx.product.update({ where: { id: variant.productId }, data: { status: "hidden" } });
          }
        }
        const supplierCost = order.items.reduce((sum, item) => sum + item.costCents * item.quantity, 0);
        await tx.order.update({
          where: { id: order.id },
          data: {
            status: "paid",
            email: session.email || order.email,
            shippingAddressJson: JSON.stringify(session.address ?? {}),
            supplierCostCents: supplierCost,
            profitCents: orderProfitCents({
              subtotalCents: order.subtotalCents,
              shippingCents: order.shippingCents,
              paymentFeeBps: order.store.paymentFeeBps,
              paymentFixedFeeCents: order.store.paymentFixedFeeCents,
              supplierLandedCostCents: supplierCost,
            }),
            supplierError: warnings.length ? warnings.join(" ") : undefined,
            stripeSessionId: session.id || order.stripeSessionId,
          },
        });
        await tx.analyticsEvent.create({
          data: { storeId: order.storeId, type: "sale", path: `/orders/${order.id}`, productId: null },
        });
        return { already: false };
      });
    },
    async sendConfirmation(snapshot) {
      await emailOrder(snapshot.id, origin, "confirmation");
    },
    async pushToSupplier(snapshot) {
      await pushOrder(snapshot.id);
    },
    async recordFollowUpError(orderId, message) {
      const order = await db().order.findUnique({ where: { id: orderId } });
      if (!order) return;
      const field = message.startsWith("confirmation:") ? "emailError" : "supplierError";
      await db().order.update({ where: { id: orderId }, data: { [field]: message.slice(0, 500) } });
    },
    async markFailed(orderId) {
      await db().order.updateMany({ where: { id: orderId, status: "pending" }, data: { status: "failed" } });
    },
  };
}

export async function emailOrder(orderId: string, origin: string, kind: "confirmation" | "shipping"): Promise<void> {
  const order = await db().order.findUnique({ where: { id: orderId }, include: { items: true, store: true } });
  if (!order || order.email.endsWith("@checkout.invalid")) return;
  const payload = {
    storeName: order.store.name,
    orderNumber: order.number,
    email: order.email,
    currency: order.currency,
    lines: order.items.map((item) => ({ title: item.title, quantity: item.quantity, priceCents: item.priceCents })),
    subtotalCents: order.subtotalCents,
    shippingCents: order.shippingCents,
    totalCents: order.totalCents,
    orderUrl: `${origin}/orders/${order.id}`,
    supportEmail: order.store.supportEmail || process.env.EMAIL_REPLY_TO,
  };
  const rendered = kind === "shipping" && order.trackingNumber
    ? renderShippingUpdate({ ...payload, trackingNumber: order.trackingNumber, trackingUrl: order.trackingUrl || undefined, carrier: order.carrier || undefined })
    : renderOrderConfirmation(payload);
  const result = await sendTransactional({
    to: order.email,
    from: fromAddress(order.store.name),
    subject: rendered.subject,
    html: rendered.html,
    text: rendered.text,
    replyTo: process.env.EMAIL_REPLY_TO || order.store.supportEmail || undefined,
    idempotencyKey: kind === "shipping" ? `shipping-update/${order.id}/${order.trackingNumber}` : `order-confirmation/${order.id}`,
  });
  if ("error" in result && result.error) {
    await db().order.update({ where: { id: order.id }, data: { emailError: result.error.slice(0, 500) } });
  }
}

export async function pushOrder(orderId: string): Promise<void> {
  const order = await db().order.findUnique({ where: { id: orderId }, include: { items: true, store: true } });
  if (!order || order.supplierOrderId || !order.supplierConnector) return;
  const address = JSON.parse(order.shippingAddressJson || "{}") as PaidSession["address"];
  if (order.supplierConnector === "manual") {
    await pushManualOrder(order, address);
    return;
  }
  const items = order.items.filter((item) => item.supplierVid);
  if (!items.length) return;
  if (!address?.line1 || !address.country) {
    await db().order.update({ where: { id: order.id }, data: { supplierError: "Paid order is missing a shipping address, so it was not sent to the supplier." } });
    return;
  }
  try {
    const connector = getConnector(order.supplierConnector);
    const variantIds = items.map((item) => item.variantId).filter((id): id is string => Boolean(id));
    const variants = await db().variant.findMany({ where: { id: { in: variantIds } }, include: { product: true } });
    const warehouseOf = (variantId: string | null) => {
      const code = variants.find((variant) => variant.id === variantId)?.product.warehouse?.trim().toUpperCase();
      return code === "US" ? "US" : "CN";
    };
    // One CJ order per warehouse: CJ quotes freight and ships from a single origin.
    const groups = new Map<string, typeof items>();
    for (const item of items) {
      const key = warehouseOf(item.variantId);
      groups.set(key, [...(groups.get(key) ?? []), item]);
    }
    const address_ = {
      name: address.name || order.email,
      phone: address.phone || undefined,
      line1: address.line1 || "",
      line2: address.line2 || undefined,
      city: address.city || "",
      state: address.state || undefined,
      postalCode: address.postalCode || undefined,
      countryCode: address.country || shipTo(order.store)[0] || "US",
    };
    const ids: string[] = [];
    for (const [from, groupItems] of groups) {
      const result = await connector.pushOrder(
        {
          orderNumber: groups.size > 1 ? `SM-${order.number}-${from}` : `SM-${order.number}`,
          email: order.email,
          address: address_,
          fromCountryCode: from,
          items: groupItems.map((item) => {
            const variant = variants.find((candidate) => candidate.id === item.variantId);
            return {
              supplierVid: item.supplierVid || undefined,
              supplierProductId: variant?.product.supplierProductId || undefined,
              sku: item.sku,
              quantity: item.quantity,
              title: item.title,
              // Print-on-demand suppliers need the artwork and placement saved by the T-shirt studio.
              printFileUrl: variant?.printFileUrl || variant?.product.printFileUrl || undefined,
              printPlacement: variant?.product.printPlacement || undefined,
            };
          }),
        },
        { env: await supplierEnvForStore(order.storeId, order.supplierConnector), shipToCountry: address.country || "US" },
      );
      ids.push(result.supplierOrderId);
    }
    await db().order.update({
      where: { id: order.id },
      data: {
        supplierOrderId: ids[0],
        supplierError: ids.length > 1 ? `Split into ${ids.length} CJ orders (one per warehouse): ${ids.join(", ")}` : null,
      },
    });
  } catch (error) {
    await db().order.update({
      where: { id: order.id },
      data: { supplierError: error instanceof Error ? error.message.slice(0, 500) : "Supplier push failed." },
    });
  }
}

type ManualOrder = {
  id: string;
  storeId: string;
  number: number;
  email: string;
  items: { sku: string; quantity: number; title?: string }[];
  store: { name: string; supportEmail: string | null };
};

async function pushManualOrder(order: ManualOrder, address: PaidSession["address"]): Promise<void> {
  if (!address?.line1 || !address.country) {
    await db().order.update({
      where: { id: order.id },
      data: { supplierError: "Paid order is missing a shipping address, so it was not marked ready for manual fulfillment." },
    });
    return;
  }
  const snapshot = await getModuleSnapshot(order.storeId, "suppliers").catch(() => null);
  const config = suppliersConfigSchema.parse(snapshot?.config ?? {});
  const notifyEmail = config.manualNotifyEmail || order.store.supportEmail || "";
  const built = buildManualFulfillment(
    {
      orderNumber: `SM-${order.number}`,
      email: order.email,
      address: {
        name: address.name || order.email,
        phone: address.phone || undefined,
        line1: address.line1 || "",
        line2: address.line2 || undefined,
        city: address.city || "",
        state: address.state || undefined,
        postalCode: address.postalCode || undefined,
        countryCode: address.country,
      },
      items: order.items.map((item) => ({ sku: item.sku, quantity: item.quantity, title: item.title })),
    },
    { env: process.env, notifyEmail, storeName: order.store.name },
  );
  await db().order.update({
    where: { id: order.id },
    data: { supplierOrderId: built.supplierOrderId, supplierConnector: "manual", supplierError: null },
  });
  if (!built.notice) return;
  const result = await sendTransactional({
    to: built.notice.to,
    from: fromAddress(order.store.name),
    subject: built.notice.subject,
    html: built.notice.html,
    text: built.notice.text,
    idempotencyKey: `manual-fulfillment/${order.id}`,
  });
  if ("error" in result && result.error) {
    await db().order.update({ where: { id: order.id }, data: { supplierError: result.error.slice(0, 500) } });
  }
}

export function originFromHeaders(headerList: { get(name: string): string | null }): string {
  return requestOrigin(headerList);
}
