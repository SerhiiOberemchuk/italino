import "server-only";

import { createHash } from "node:crypto";
import { cents, paymentBalance, type PaymentBalance } from "@/lib/checkout/payment-balance";
import { crmGet, crmPost, CrmError } from "./client";
import { storefrontUrl } from "@/lib/site-url";
import { ROZETKAPAY_PAYMENT_KEY } from "@/lib/store";
import { CRM_ORDER_STATUSES, type CrmOrderStatus } from "./types";

const STORE_ORDER_ID = /^italino-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type CrmOrderDetail = {
  data: {
    externalId: string;
    /** Людський номер CRM, напр. «20260920-023». Старі замовлення можуть його не мати. */
    number?: string | null;
    status: CrmOrderStatus;
    totalAmount: string;
    currency: string;
    createdAt: string;
    updatedAt: string;
    /** Знімки позицій на момент замовлення; поля — як у рядках `crm_order_items`. */
    items?: unknown;
    payments?: unknown;
    shippingThresholdAmount?: string | null;
    delivery?: { shippingPayer?: "shop" | "buyer" | null } | null;
  };
};

/** Рядок квитанції. `total` уже з урахуванням знижки рядка. */
export type StoreOrderItem = {
  /** id товару CRM (те саме, що offerId у Google Merchant); `null` для рядка без товару каталогу. */
  productId: string | null;
  name: string;
  sku: string | null;
  quantity: number;
  unitPrice: number;
  total: number;
};

export type StoreOrderStatus = PaymentBalance & {
  orderId: string;
  transactionId: string;
  /** Що показувати покупцеві й диктувати менеджеру; адреса сторінки лишається на orderId. */
  number: string | null;
  orderStatus: CrmOrderStatus | "unknown";
  totalAmount: string;
  currency: string;
  createdAt: string;
  updatedAt: string;
  items: StoreOrderItem[];
  shippingThresholdAmount?: string | null;
  shippingPayer?: "shop" | "buyer" | null;
};

type CrmPaymentLink = {
  data: {
    checkoutUrl: string;
    expiresAt: string | null;
    amount: string | null;
    provider: string | null;
    currency: string | null;
    returnUrl: string | null;
  };
};

function validOrderId(orderId: string): boolean {
  return STORE_ORDER_ID.test(orderId);
}

function orderItems(raw: unknown): StoreOrderItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((row: unknown) => {
    if (!row || typeof row !== "object") return [];
    const item = row as Record<string, unknown>;
    const quantity = Number(item.quantity);
    const unitPrice = Number(item.unitPrice);
    if (typeof item.productName !== "string" || !Number.isFinite(quantity) || !Number.isFinite(unitPrice)) return [];
    const discount = Number(item.discount ?? 0);
    return [{
      productId: typeof item.productId === "string" && item.productId ? item.productId : null,
      name: item.productName,
      sku: typeof item.sku === "string" && item.sku ? item.sku : null,
      quantity,
      unitPrice,
      // Та сама формула, що `calcOrderItemTotal` у CRM: знижка рядка — у відсотках.
      total: unitPrice * quantity * (1 - (Number.isFinite(discount) ? discount : 0) / 100),
    }];
  });
}

export async function getStoreOrderStatus(orderId: string): Promise<StoreOrderStatus> {
  if (!validOrderId(orderId)) throw new CrmError("ORDER_NOT_FOUND", 404);
  const path = `orders/${encodeURIComponent(orderId)}`;
  const { data: detail } = await crmGet<CrmOrderDetail>(path);
  if (!detail || detail.externalId !== orderId) throw new CrmError("ORDER_NOT_FOUND", 404);
  const total = cents(detail.totalAmount);
  if (total === null || typeof detail.currency !== "string" || !/^[A-Z]{3}$/.test(detail.currency)) {
    throw new CrmError("INVALID_ORDER", 502);
  }
  const orderStatus = CRM_ORDER_STATUSES.includes(detail.status) ? detail.status : "unknown";
  // Підтримка старих CRM без вкладених платежів. Порожній масив уже є повною відповіддю.
  const payments = detail.payments === undefined
    ? (await crmGet<{ data?: unknown }>(`${path}/payments`)).data : detail.payments;
  return {
    orderId,
    transactionId: createHash("sha256").update(`italino:conversion:${orderId}`).digest("hex").slice(0, 32),
    number: typeof detail.number === "string" && detail.number.trim() ? detail.number.trim() : null,
    orderStatus,
    ...paymentBalance(payments, orderStatus, total, detail.currency),
    totalAmount: detail.totalAmount,
    currency: detail.currency,
    createdAt: detail.createdAt,
    updatedAt: detail.updatedAt,
    items: orderItems(detail.items),
    shippingThresholdAmount: cents(detail.shippingThresholdAmount) !== null ? detail.shippingThresholdAmount : null,
    shippingPayer: detail.delivery?.shippingPayer ?? null,
  };
}

function paymentLinkMatches(link: CrmPaymentLink["data"], amount: number, returnUrl: string): boolean {
  if (!link || link.currency !== "UAH" || link.provider !== ROZETKAPAY_PAYMENT_KEY ||
    link.returnUrl !== returnUrl || cents(link.amount) !== amount ||
    (link.expiresAt !== null && !(Date.parse(link.expiresAt) > Date.now()))) return false;
  try {
    const url = new URL(link.checkoutUrl);
    return url.protocol === "https:" && !url.port && !url.username && !url.password
      && (url.hostname === "rozetkapay.com" || url.hostname.endsWith(".rozetkapay.com"));
  } catch { return false; }
}

/** Для нового замовлення checkout уже знає суму. Повторна оплата завжди перевіряє баланс. */
export async function paymentLinkForNewOrder(orderId: string, total: number, reuse = false): Promise<CrmPaymentLink["data"]> {
  const amount = Math.round(total * 100);
  if (!validOrderId(orderId) || !Number.isSafeInteger(amount) || amount <= 0) throw new CrmError("PAYMENT_NOT_AVAILABLE", 400);
  const path = `orders/${encodeURIComponent(orderId)}/payment-link`;
  const returnUrl = storefrontUrl(`/order/${encodeURIComponent(orderId)}`);
  if (!returnUrl) throw new CrmError("INVALID_RETURN_URL", 503);
  if (reuse) {
    try {
      const { data } = await crmGet<CrmPaymentLink>(path);
      if (paymentLinkMatches(data, amount, returnUrl)) return data;
    } catch (error) {
      if (!(error instanceof CrmError) || error.status !== 404) throw error;
    }
  }
  const { data } = await crmPost<CrmPaymentLink>(path, { provider: ROZETKAPAY_PAYMENT_KEY, ttl: "24h", returnUrl });
  if (!paymentLinkMatches(data, amount, returnUrl)) throw new CrmError("INVALID_PAYMENT_LINK", 502);
  return data;
}

export async function getOrCreatePaymentLink(orderId: string): Promise<CrmPaymentLink["data"]> {
  const order = await getStoreOrderStatus(orderId);
  if (!order.canPay || order.remainingAmount === null) throw new CrmError("PAYMENT_NOT_AVAILABLE", 400);
  return paymentLinkForNewOrder(orderId, order.remainingAmount, true);
}
