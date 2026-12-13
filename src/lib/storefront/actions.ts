"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { countryFromHeaders } from "../analytics/country";
import { db } from "../db";
import { requestOrigin } from "../host";
import { startCheckout } from "../orders/checkout";
import { parseCart, type Cart } from "../store/cart";
import { getCurrentStore } from "../store/current";

const CART = "sm_cart";
const MAX_PER_LINE = 10;

export async function readCart(): Promise<Cart> {
  const jar = await cookies();
  return parseCart(jar.get(CART)?.value);
}

async function writeCart(cart: Cart) {
  const jar = await cookies();
  jar.set(CART, JSON.stringify(cart), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 30 });
}

export async function addToCart(formData: FormData) {
  const variantId = String(formData.get("variantId") || "");
  const intent = String(formData.get("intent") || "cart");
  const requested = Math.floor(Number(formData.get("quantity")) || 1);
  const store = await getCurrentStore();
  if (!store || !variantId) redirect("/cart");
  const variant = await db().variant.findFirst({ where: { id: variantId, product: { storeId: store.id, status: "active" } } });
  if (!variant) redirect("/cart");
  const limit = Math.max(1, Math.min(MAX_PER_LINE, store.autoHideOutOfStock ? variant.stock : MAX_PER_LINE));
  const cart = await readCart();
  const role = formData.get("role") === "upsell" ? "upsell" : undefined;
  const existing = cart.items.find((item) => item.variantId === variantId);
  if (existing) {
    existing.quantity = Math.min(limit, existing.quantity + Math.max(1, requested));
    if (role) existing.role = role;
  } else cart.items.push({ variantId, quantity: Math.min(limit, Math.max(1, requested)), ...(role ? { role } : {}) });
  await writeCart(cart);
  const headerList = await headers();
  await db().analyticsEvent.create({
    data: { storeId: store.id, type: "add_to_cart", path: "/cart", productId: variant.productId, country: countryFromHeaders(headerList) },
  });
  await db().productMetric.upsert({
    where: { productId: variant.productId },
    update: { addToCarts: { increment: 1 } },
    create: { productId: variant.productId, addToCarts: 1 },
  });
  redirect(intent === "buy" ? "/cart#checkout" : "/cart");
}

export async function updateCart(formData: FormData) {
  const variantId = String(formData.get("variantId") || "");
  const quantity = Math.floor(Number(formData.get("quantity")));
  const store = await getCurrentStore();
  const variant = store ? await db().variant.findFirst({ where: { id: variantId, product: { storeId: store.id } } }) : null;
  const limit = Math.max(1, Math.min(MAX_PER_LINE, store?.autoHideOutOfStock && variant ? variant.stock : MAX_PER_LINE));
  const cart = await readCart();
  cart.items = cart.items
    .map((item) => (item.variantId === variantId ? { ...item, quantity: Number.isFinite(quantity) ? Math.min(limit, quantity) : item.quantity } : item))
    .filter((item) => item.quantity > 0);
  await writeCart(cart);
  redirect("/cart");
}

export async function removeFromCart(formData: FormData) {
  const variantId = String(formData.get("variantId") || "");
  const cart = await readCart();
  cart.items = cart.items.filter((item) => item.variantId !== variantId);
  await writeCart(cart);
  redirect("/cart");
}

export async function checkout(formData: FormData) {
  const store = await getCurrentStore();
  if (!store) redirect("/setup");
  const email = String(formData.get("email") || "").trim();
  const cart = await readCart();
  const headerList = await headers();
  const result = await startCheckout({
    storeId: store.id,
    email: email || undefined,
    items: cart.items,
    origin: requestOrigin(headerList),
    country: countryFromHeaders(headerList),
  });
  if ("error" in result) redirect(`/cart?error=${encodeURIComponent(result.error)}`);
  const jar = await cookies();
  jar.delete(CART);
  redirect(result.url);
}
