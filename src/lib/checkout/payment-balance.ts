import type { CrmOrderStatus } from "@/lib/crm/types";

type PaymentState = "paid" | "pending" | "failed" | "partially_paid" | "refunded"
  | "partially_refunded" | "unknown" | "authorized";

export type PaymentBalance = {
  paymentStatus: PaymentState;
  paidAmount: number | null;
  remainingAmount: number | null;
  canPay: boolean;
  paidAt: string | null;
};

/** Невідомий формат суми — не нуль. Не відкриваємо оплату за неповним балансом. */
export function cents(value: unknown): number | null {
  if ((typeof value !== "string" && typeof value !== "number") || !/^\d+(?:\.\d{1,2})?$/.test(String(value))) return null;
  const [whole, fraction = ""] = String(value).split(".");
  const result = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(result) ? result : null;
}

export function paymentBalance(
  payments: unknown,
  orderStatus: CrmOrderStatus | "unknown",
  total: number,
  currency: string,
): PaymentBalance {
  let net = 0;
  let failed = false;
  let pending = false;
  let authorized = false;
  let refunded = orderStatus === "refunded";
  let partialRefund = false;
  let unresolved = !Array.isArray(payments);
  const times: string[] = [];
  for (const payment of Array.isArray(payments) ? payments : []) {
    switch (payment?.status) {
      case "failed":
      case "cancelled": failed = true; continue;
      case "pending": pending = true; continue;
      case "authorized": authorized = true; continue;
      case "refunded": refunded = true; continue;
      case "partially_refunded": partialRefund = true; break;
      case "paid": break;
      default: unresolved = true; continue;
    }
    const amount = cents(payment.amount);
    const returned = payment.status === "partially_refunded" ? cents(payment.refundedAmount) : 0;
    if (payment.currency !== currency || amount === null || amount === 0 || returned === null || returned > amount) {
      unresolved = true;
      continue;
    }
    net += amount - returned;
    if (typeof payment.paidAt === "string" && Number.isFinite(Date.parse(payment.paidAt))) times.push(payment.paidAt);
  }
  // Повернення не відновлює заборгованість. Часткові й неоднозначні розрахунки
  // погоджує менеджер, повторне посилання на повну суму в цих випадках заборонене.
  const state: PaymentState = orderStatus === "refunded" ? "refunded"
    : partialRefund || (refunded && net > 0) ? "partially_refunded"
    : refunded ? "refunded"
    : unresolved || !Number.isSafeInteger(net) || total <= 0 || net > total ? "unknown"
    : net === total ? "paid"
    : authorized ? "authorized"
    : net > 0 ? "partially_paid"
    : pending || !failed ? "pending" : "failed";
  const active = !["unknown", "cancelled", "refunded", "delivered"].includes(orderStatus);
  return {
    paymentStatus: state,
    paidAmount: unresolved ? null : net / 100,
    remainingAmount: unresolved || refunded || partialRefund || authorized || !active ? null : Math.max(0, total - net) / 100,
    canPay: active && currency === "UAH" && (state === "pending" || state === "failed"),
    paidAt: state === "paid" ? times.sort((a, b) => Date.parse(a) - Date.parse(b))[0] ?? null : null,
  };
}
