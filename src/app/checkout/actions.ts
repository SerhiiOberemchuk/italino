"use server";

import { revalidateTag } from "next/cache";
import { headers } from "next/headers";
import type { CartItem } from "@/lib/cart-item";
import { sellableQuantity } from "@/lib/catalog/variants";
import { getLiveCapabilities, getLiveProductsBySkus } from "@/lib/crm/catalog";
import { modelTag, skuTag } from "@/lib/crm/revalidate-tags";
import { crmPost, CrmError } from "@/lib/crm/client";
import { getEurUahRate } from "@/lib/crm/currency-rates";
import { getOrCreatePaymentLink, getStoreOrderStatus, paymentLinkForNewOrder } from "@/lib/crm/orders";
import type { CrmOrderIntakeResponse, CrmProduct } from "@/lib/crm/types";
import { parseAttributionInput } from "@/lib/attribution";
import { clientKeyFromHeaders, allowRequest } from "@/lib/rate-limit";
import { includeDeliveryInPrices, italyDeliveryCharge, italyDeliveryEur } from "@/lib/shipping/italy";
import { shippingMethod } from "@/lib/shipping/methods";
import { formatDispatchDate, nextDispatch } from "@/lib/shipping/schedule";
import { ROZETKAPAY_PAYMENT_KEY } from "@/lib/store";
import { checkoutContactErrors, type CheckoutFieldErrors } from "@/lib/checkout/contact-validation";

export type CheckoutActionState = {
  status: "idle" | "error" | "cart_changed" | "success";
  message?: string;
  fieldErrors?: CheckoutFieldErrors;
  items?: CartItem[];
  orderId?: string;
  paymentUrl?: string;
  paymentPending?: boolean;
  total?: number;
  deliveryRate?: number | null;
  freeShippingFrom?: number | null;
};

type RequestedLine = {
  sku: string;
  quantity: number;
  price: number;
  currency: string;
};

const UNAVAILABLE = ["out_of_stock", "discontinued"];
const ATTEMPT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const NP_REF = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function text(value: FormDataEntryValue | null, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function requestedLines(value: unknown): RequestedLine[] | null {
  if (!Array.isArray(value) || value.length < 1 || value.length > 100) return null;

  const lines = new Map<string, RequestedLine>();
  for (const item of value) {
    if (!item || typeof item !== "object") return null;
    const candidate = item as Record<string, unknown>;
    const sku = typeof candidate.sku === "string" ? candidate.sku.trim().slice(0, 120) : "";
    const quantity = Number(candidate.quantity);
    const price = Number(candidate.price);
    const currency = typeof candidate.currency === "string" ? candidate.currency.trim().slice(0, 8) : "";
    if (
      !sku
      || !Number.isInteger(quantity)
      || quantity < 1
      || quantity > 99
      || !Number.isFinite(price)
      || price < 0
      || !currency
    ) return null;

    const existing = lines.get(sku);
    if (existing) {
      if (existing.price !== price || existing.currency !== currency) return null;
      existing.quantity += quantity;
      if (existing.quantity > 99) return null;
    } else {
      lines.set(sku, { sku, quantity, price, currency });
    }
  }
  return [...lines.values()];
}

function currentCartItem(product: CrmProduct, quantity: number): CartItem {
  const key = product.productGroupId ?? product.id;
  return {
    productId: product.id,
    sku: product.sku ?? "",
    name: product.name,
    image: product.images[0]?.url ?? null,
    price: product.price ?? 0,
    currency: product.currency,
    color: product.color,
    size: product.size,
    quantity,
    href: `/product/${encodeURIComponent(key)}?sku=${encodeURIComponent(product.sku ?? "")}`,
    maxQuantity: sellableQuantity(product),
    weight: product.weight ?? null,
  };
}

/** Звіряє запитаний кошик із живими даними CRM: ціна, статус, наявність. */
async function reconcileCart(requested: RequestedLine[]): Promise<{
  cartItems: CartItem[];
  cartChanged: boolean;
  modelKeys: string[];
}> {
  const liveProducts = await getLiveProductsBySkus(requested.map(({ sku }) => sku));
  const cartItems: CartItem[] = [];
  const modelKeys = new Set<string>();
  let cartChanged = false;

  for (const line of requested) {
    const product = liveProducts.get(line.sku);
    if (product) modelKeys.add(product.productGroupId ?? product.id);
    if (
      !product
      || !product.sku
      || product.price === null
      || product.currency !== "UAH"
      || product.status !== "active"
      || UNAVAILABLE.includes(product.availability)
    ) {
      cartChanged = true;
      continue;
    }

    const sellable = sellableQuantity(product);
    const available = sellable === null ? 99 : Math.min(99, Math.floor(sellable));
    const quantity = Math.min(line.quantity, available);
    if (quantity < 1) {
      cartChanged = true;
      continue;
    }
    cartItems.push(currentCartItem(product, quantity));
    if (quantity !== line.quantity || product.price !== line.price || product.currency !== line.currency) {
      cartChanged = true;
    }
  }
  return {
    cartItems,
    cartChanged: cartChanged || cartItems.length !== requested.length,
    modelKeys: [...modelKeys],
  };
}

/** Кошик після відмови CRM `insufficient_stock`: кількості зрізано до `available`, нульові рядки прибрано. */
async function cartAfterStockRefusal(requested: RequestedLine[], error: CrmError): Promise<CartItem[]> {
  const availableBySku = new Map<string, number>();
  for (const detail of error.details ?? []) {
    if (detail.sku && typeof detail.available === "number") {
      availableBySku.set(detail.sku, Math.max(0, Math.floor(detail.available)));
    }
  }
  if (!availableBySku.size) return (await reconcileCart(requested)).cartItems;

  const clamped = requested.flatMap((line) => {
    const available = availableBySku.get(line.sku);
    const quantity = available === undefined ? line.quantity : Math.min(line.quantity, available);
    return quantity < 1 ? [] : [{ ...line, quantity }];
  });
  return clamped.length ? (await reconcileCart(clamped)).cartItems : [];
}

function invalidatePurchase(modelKeys: string[], requested: RequestedLine[]) {
  try {
    for (const key of modelKeys) revalidateTag(modelTag(key), { expire: 0 });
    for (const item of requested) revalidateTag(skuTag(item.sku), { expire: 0 });
  } catch {
    console.error("[Checkout] cache invalidation failed");
  }
}

// Лише успішний дедуплікований POST підтверджує збіг даних покупця й доставки.
// Наявність замовлення з тим самим ID не означає, що виправлена адреса збережена.
async function recoverCheckout(
  orderId: string, modelKeys: string[], requested: RequestedLine[], conflict = false,
): Promise<CheckoutActionState | null> {
  try {
    await getStoreOrderStatus(orderId);
    invalidatePurchase(modelKeys, requested);
    return {
      status: "error",
      orderId,
      message: conflict
        ? "Замовлення вже створено з іншими даними. Зміни не збережено. Перед оплатою узгодьте їх із менеджером."
        : "Ми знайшли ваше попереднє замовлення. Перевірте його, перш ніж оплачувати. Щоб змінити дані, зверніться до менеджера.",
    };
  } catch (error) {
    if (error instanceof CrmError && error.status === 404) return null;
    throw error;
  }
}

function checkoutError(error: unknown): string {
  if (error instanceof CrmError && error.status === 429) return "Забагато запитів до магазину. Спробуйте за хвилину.";
  if (error instanceof CrmError && (error.code === "CONNECTION_FAILED" || error.status >= 500)) {
    return "Сервіс замовлень тимчасово недоступний. Спробуйте ще раз.";
  }
  return "Не вдалося створити замовлення. Спробуйте ще раз.";
}

export async function submitCheckout(
  _previousState: CheckoutActionState,
  formData: FormData,
): Promise<CheckoutActionState> {
  const requestHeaders = await headers();
  if (!allowRequest(`checkout:${clientKeyFromHeaders(requestHeaders)}`, 10)) {
    return { status: "error", message: "Забагато спроб. Спробуйте за хвилину." };
  }

  const attemptId = text(formData.get("attemptId"), 64);
  if (!ATTEMPT_ID.test(attemptId)) {
    return { status: "error", message: "Оновіть сторінку та повторіть оформлення." };
  }
  const orderId = `italino-${attemptId}`;

  let rawLines: unknown;
  try {
    rawLines = JSON.parse(text(formData.get("items"), 50_000));
  } catch {
    return { status: "error", message: "Кошик має некоректний формат." };
  }
  const requested = requestedLines(rawLines);
  if (!requested) {
    return { status: "error", message: "Кошик порожній або містить некоректні дані." };
  }

  const firstName = text(formData.get("firstName"), 120);
  const lastName = text(formData.get("lastName"), 120);
  const phone = text(formData.get("phone"), 50);
  const email = text(formData.get("email"), 255);
  const city = text(formData.get("city"), 120);
  const branch = text(formData.get("branch"), 200);
  const shipping = text(formData.get("shipping"), 120);
  const payment = text(formData.get("payment"), 50);
  const consent = text(formData.get("consent"), 20);
  const fieldErrors = checkoutContactErrors({ firstName, lastName, phone, email, city, consent });
  if (Object.keys(fieldErrors).length) {
    return { status: "error", message: "Перевірте позначені поля.", fieldErrors };
  }

  try {
    const quotedDelivery = text(formData.get("deliveryCost"), 30);
    const [cart, capabilities, requestedRate] = await Promise.all([
      reconcileCart(requested), getLiveCapabilities(), quotedDelivery === "0" ? null : getEurUahRate(),
    ]);
    const { cartItems, cartChanged, modelKeys } = cart;
    const total = cartItems.reduce((sum, item) => sum + Math.round(item.price * 100) * item.quantity, 0) / 100;
    if (cartChanged || cartItems.length !== requested.length) {
      const existing = await recoverCheckout(orderId, modelKeys, requested);
      if (existing) return existing;
      return {
        status: "cart_changed",
        message: "Ціна або наявність змінилася. Ми оновили кошик — перевірте його перед оплатою.",
        items: cartItems,
        total,
      };
    }

    if (
      capabilities.cart.currency !== "UAH"
      || (capabilities.cart.minOrderAmount !== null && total < capabilities.cart.minOrderAmount)
    ) {
      return { status: "error", message: "Сума замовлення не відповідає умовам магазину." };
    }

    const delivery = shippingMethod(shipping);
    const rozetkapay = capabilities.payments.find(
      (method) => method.key === ROZETKAPAY_PAYMENT_KEY && method.paymentLink,
    );
    if (!delivery) return { status: "error", message: "Обраний спосіб доставки недоступний." };
    if (!branch) return { status: "error", message: "Вкажіть відділення або поштомат Нової Пошти.",
      fieldErrors: { branchRef: "Оберіть відділення або поштомат зі списку" } };
    if (payment !== ROZETKAPAY_PAYMENT_KEY || !rozetkapay) {
      return { status: "error", message: "Онлайн-оплата тимчасово недоступна. Спробуйте пізніше." };
    }

    const freeFrom = capabilities.cart.freeShippingThreshold;
    const eurRate = quotedDelivery === "0" && (freeFrom === null || total < freeFrom)
      ? await getEurUahRate() : requestedRate;
    const deliveryCost = italyDeliveryCharge(cartItems, total, eurRate, freeFrom);
    if (deliveryCost === null) {
      const existing = await recoverCheckout(orderId, modelKeys, requested);
      if (existing) return existing;
      return { status: "error", message: "Не вдалося розрахувати доставку. Спробуйте пізніше." };
    }
    if (!/^\d+$/.test(quotedDelivery) || Number(quotedDelivery) !== deliveryCost) {
      const existing = await recoverCheckout(orderId, modelKeys, requested);
      if (existing) return existing;
      return { status: "cart_changed", message: "Вартість доставки змінилася. Перевірте підсумок перед оплатою.", items: cartItems, total, deliveryRate: eurRate, freeShippingFrom: freeFrom };
    }

    const cityRef = text(formData.get("cityRef"), 64);
    const branchRef = text(formData.get("branchRef"), 64);
    const refs = NP_REF.test(cityRef) && NP_REF.test(branchRef) ? { cityRef, branchRef } : {};
    const lines = includeDeliveryInPrices(cartItems, deliveryCost);
    if (lines.length > 100) {
      return { status: "error", message: "У кошику забагато різних позицій для розрахунку доставки. Оформіть два замовлення." };
    }

    // Блок лише коли є що сказати: порожні поля CRM колись відхиляла, а мітка не варта замовлення.
    const attribution = parseAttributionInput(text(formData.get("attribution"), 8_000));

    let order: CrmOrderIntakeResponse;
    try {
      order = await crmPost<CrmOrderIntakeResponse>("orders", {
        externalId: orderId,
        ...(attribution ? { attribution } : {}),
        stockCheck: "strict",
        currency: "UAH",
        shippingThresholdAmount: total.toFixed(2),
        items: lines,
        customer: {
          firstName,
          lastName,
          phone,
          email,
          shippingAddress: { country: "UA", city, line1: branch },
        },
        delivery: {
          carrier: delivery.key,
          method: delivery.method,
          branch,
          ...refs,
          cod: false,
          shippingPayer: "shop",
          comment: text(formData.get("comment"), 1000) || undefined,
        },
        notes: [
          "Замовлення сайту Italino.",
          `Найближча відправка: ${formatDispatchDate(nextDispatch())}.`,
          "Онлайн-оплата.",
          deliveryCost === 0
            ? `Безкоштовна доставка від ${freeFrom} UAH. ТТН за рахунок відправника.`
            : `Доставка з Італії: ${italyDeliveryEur(cartItems)} EUR, курс ${eurRate} UAH/EUR, ${deliveryCost} UAH. ТТН за рахунок відправника.`,
        ].join(" "),
      });
    } catch (error) {
      if (error instanceof CrmError && (error.status === 409 || error.status >= 500 ||
        error.code === "CONNECTION_FAILED" || error.code === "INVALID_RESPONSE")) {
        const existing = await recoverCheckout(orderId, modelKeys, requested, error.code === "IDEMPOTENCY_CONFLICT");
        if (existing) return existing;
        if (error.status === 409 && error.reason === "insufficient_stock") {
          const items = await cartAfterStockRefusal(requested, error);
          return {
            status: "cart_changed",
            message: "Наявність змінилася. Ми оновили кошик — перевірте його перед оплатою.",
            items,
            total: items.reduce((sum, item) => sum + item.price * item.quantity, 0),
          };
        }
      }
      throw error;
    }

    if (order.data.externalId !== orderId || typeof order.data.deduplicated !== "boolean") {
      throw new CrmError("INVALID_ORDER", 502);
    }
    // Відповідь першого POST могла загубитися, тому й повтор оновлює обидва кеші.
    invalidatePurchase(modelKeys, requested);

    let paymentUrl: string | undefined;
    let paymentPending = false;
    try {
      const link = order.data.deduplicated
        ? await getOrCreatePaymentLink(orderId)
        : await paymentLinkForNewOrder(orderId, total + deliveryCost);
      paymentUrl = link.checkoutUrl;
      paymentPending = !paymentUrl;
    } catch {
      paymentPending = true;
    }

    return {
      status: "success",
      orderId: order.data.externalId,
      paymentUrl,
      paymentPending,
      total: total + deliveryCost,
    };
  } catch (error) {
    console.error("[Checkout]", error instanceof CrmError
      ? { code: error.code, status: error.status, requestId: error.requestId }
      : { code: "UNKNOWN" });
    return { status: "error", message: checkoutError(error) };
  }
}
