import "server-only";
import { crm, CrmError } from "./catalog";
import type { CheckoutSettings } from "./checkout-settings";
import type { Locale } from "./messages";

export const orderIdPattern = /^italino-eu-[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const checkout = { fresh: true, checkout: true };
type OrderDetail = { externalId: string; currency: string; totalAmount: string | number; status: string };
type PaymentLink = { checkoutUrl: string; currency: string | null; provider: string | null; returnUrl: string | null };

export async function stripeReady() {
  try {
    const { data } = await crm<{ data: { payments: { key: string; status: string; paymentLink?: boolean }[] } }>("capabilities", checkout);
    return data.payments.some((payment) => payment.key === "stripe" && payment.status === "active" && payment.paymentLink);
  } catch { return false; }
}

export async function orderStatus(id: string) {
  const [order, payments] = await Promise.all([
    crm<{ data: OrderDetail }>(`orders/${id}`, checkout),
    crm<{ data: { status: string }[] }>(`orders/${id}/payments`, checkout),
  ]);
  if (order.data.externalId !== id || order.data.currency !== "EUR") throw new CrmError(404);
  const statuses = payments.data.map(({ status }) => status);
  const cancelled = ["cancelled", "refunded"].includes(order.data.status) || statuses.includes("refunded");
  return { cancelled, paid: !cancelled && (statuses.includes("paid") || statuses.includes("partially_refunded")) };
}

function stripeUrl(link: PaymentLink, expected: URL) {
  const url = new URL(link.checkoutUrl);
  const returnUrl = link.returnUrl ? new URL(link.returnUrl) : null;
  return url.origin === "https://checkout.stripe.com" && !url.username && !url.password
    && link.currency === "EUR" && link.provider === "stripe"
    && returnUrl?.origin === expected.origin && returnUrl.pathname.slice(3) === expected.pathname.slice(3)
    ? url.href : undefined;
}

export async function paymentLink(id: string, locale: Locale, settings: CheckoutSettings) {
  const path = `orders/${id}/payment-link`;
  const returnUrl = new URL(`/${locale}/order/${id}`, settings.siteUrl);
  try {
    const { data } = await crm<{ data: PaymentLink }>(path, checkout);
    const existing = stripeUrl(data, returnUrl);
    if (existing) return existing;
  } catch (error) {
    if (!(error instanceof CrmError) || error.status !== 404) throw error;
  }
  const { data } = await crm<{ data: PaymentLink }>(path, {
    ...checkout,
    body: { provider: "stripe", ttl: "24h", returnUrl: returnUrl.href },
  });
  return stripeUrl(data, returnUrl);
}
