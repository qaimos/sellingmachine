export type SessionAddress = {
  name?: string | null;
  phone?: string | null;
  line1?: string | null;
  line2?: string | null;
  city?: string | null;
  state?: string | null;
  postalCode?: string | null;
  country?: string | null;
};

export type PaidSession = {
  id: string;
  paymentStatus: string | null;
  orderId: string | null;
  email?: string | null;
  amountTotal?: number | null;
  address?: SessionAddress | null;
};

export type OrderSnapshot = {
  id: string;
  status: string;
  totalCents: number;
};

export type FulfillmentDeps = {
  findOrder(id: string): Promise<OrderSnapshot | null>;
  /** Sets the order paid and decrements stock in one idempotent step. */
  commitPaidOrder(order: OrderSnapshot, session: PaidSession): Promise<{ already: boolean }>;
  sendConfirmation(order: OrderSnapshot): Promise<void>;
  pushToSupplier(order: OrderSnapshot): Promise<void>;
  recordFollowUpError(orderId: string, message: string): Promise<void>;
  markFailed(orderId: string): Promise<void>;
};

export type FulfillResult =
  | { outcome: "ignored"; reason: string }
  | { outcome: "unknown" }
  | { outcome: "already" }
  | { outcome: "fulfilled" }
  | { outcome: "failed" };

export async function fulfillPaidSession(session: PaidSession, deps: FulfillmentDeps): Promise<FulfillResult> {
  if (!session.orderId) return { outcome: "ignored", reason: "missing_order" };
  if (session.paymentStatus === "unpaid" || !session.paymentStatus) {
    return { outcome: "ignored", reason: "unpaid" };
  }
  const order = await deps.findOrder(session.orderId);
  if (!order) return { outcome: "unknown" };
  const committed = await deps.commitPaidOrder(order, session);
  if (committed.already) return { outcome: "already" };
  await safeFollowUp(deps, order.id, "confirmation", () => deps.sendConfirmation(order));
  await safeFollowUp(deps, order.id, "supplier", () => deps.pushToSupplier(order));
  return { outcome: "fulfilled" };
}

export async function failPaidSession(session: PaidSession, deps: FulfillmentDeps): Promise<FulfillResult> {
  if (!session.orderId) return { outcome: "ignored", reason: "missing_order" };
  const order = await deps.findOrder(session.orderId);
  if (!order) return { outcome: "unknown" };
  if (order.status !== "pending" && order.status !== "failed" && order.status !== "abandoned") return { outcome: "already" };
  await deps.markFailed(session.orderId);
  return { outcome: "failed" };
}

async function safeFollowUp(deps: FulfillmentDeps, orderId: string, label: string, run: () => Promise<void>) {
  try {
    await run();
  } catch (error) {
    const message = error instanceof Error ? error.message : `${label} failed`;
    await deps.recordFollowUpError(orderId, `${label}: ${message}`);
  }
}

export function sessionFromStripe(object: {
  id?: string;
  payment_status?: string | null;
  client_reference_id?: string | null;
  metadata?: { orderId?: string } | null;
  amount_total?: number | null;
  customer_details?: {
    email?: string | null;
    name?: string | null;
    phone?: string | null;
    address?: {
      line1?: string | null;
      line2?: string | null;
      city?: string | null;
      state?: string | null;
      postal_code?: string | null;
      country?: string | null;
    } | null;
  } | null;
}): PaidSession {
  const details = object.customer_details;
  return {
    id: object.id || "",
    paymentStatus: object.payment_status ?? null,
    orderId: object.client_reference_id || object.metadata?.orderId || null,
    email: details?.email,
    amountTotal: object.amount_total,
    address: {
      name: details?.name,
      phone: details?.phone,
      line1: details?.address?.line1,
      line2: details?.address?.line2,
      city: details?.address?.city,
      state: details?.address?.state,
      postalCode: details?.address?.postal_code,
      country: details?.address?.country,
    },
  };
}
