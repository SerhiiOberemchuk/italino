import { crm, CrmError, productVariant } from "../../../lib/catalog";
import { checkoutSettings } from "../../../lib/checkout-settings";
import { copy, isLocale } from "../../../lib/messages";
import { orderIdPattern, orderStatus, paymentLink, recoverOrder, stripeReady } from "../../../lib/orders";

function failure(status: number) { return Response.json({ ok: false }, { status }); }

function parseLine(value: unknown) {
  if (!value || typeof value !== "object") return null;
  const { sku, quantity, cents } = value as Record<string, unknown>;
  if (typeof sku !== "string" || !Number.isInteger(quantity) || Number(quantity) < 1 || Number(quantity) > 20
    || !Number.isSafeInteger(cents) || Number(cents) < 1) return null;
  return { sku, quantity: Number(quantity), cents: Number(cents) };
}

function parseCustomer(value: unknown) {
  if (!value || typeof value !== "object") return null;
  const input = value as Record<string, unknown>;
  const fields = { firstName: 120, lastName: 120, email: 254, phone: 40, line1: 255, city: 120, postalCode: 5, region: 2 };
  const customer = {} as Record<keyof typeof fields, string>;
  for (const [name, limit] of Object.entries(fields) as [keyof typeof fields, number][]) {
    const entry = input[name];
    if (typeof entry !== "string" || !entry.trim() || entry.trim().length > limit) return null;
    customer[name] = entry.trim();
  }
  const { firstName, lastName, email, phone, line1, city, postalCode, region } = customer;
  if (input.accepted !== "yes" || !/^\S+@[^\s@]+\.[^\s@]+$/.test(email) || !/^\+?[\d ()-]{6,40}$/.test(phone)
    || !/^\d{5}$/.test(postalCode) || !/^[a-z]{2}$/i.test(region)) return null;
  return { firstName, lastName, email, phone, shippingAddress: { line1, city, postalCode, region: region.toUpperCase(), country: "IT" } };
}

export async function POST(request: Request) {
  const settings = checkoutSettings();
  if (!settings) return failure(503);
  if (request.headers.get("origin") !== settings.siteUrl) return failure(403);
  let body: Record<string, unknown>;
  try {
    const text = await request.text();
    if (text.length > 10000) return failure(413);
    body = JSON.parse(text);
    if (!body || typeof body !== "object") return failure(400);
  } catch { return failure(400); }

  const { id, locale, shippingCents } = body;
  const customer = parseCustomer(body.customer);
  if (typeof id !== "string" || !orderIdPattern.test(id) || typeof locale !== "string" || !isLocale(locale)
    || !customer || !Array.isArray(body.items) || body.items.length < 1 || body.items.length > 40) return failure(400);
  const lines = body.items.map(parseLine).filter((line) => line !== null);
  if (lines.length !== body.items.length || new Set(lines.map(({ sku }) => sku)).size !== lines.length) return failure(400);

  try {
    if (body.retry === true) {
      const previous = await recoverOrder(id, locale);
      // The first attempt may already have reserved the last unit. Never
      // generate another payment link automatically when resolving a retry.
      if (previous) return Response.json(previous);
    }
    if (shippingCents !== settings.shippingCents) return failure(409);
    const [ready, products] = await Promise.all([
      stripeReady(), Promise.all(lines.map(({ sku }) => productVariant(sku, locale, true))),
    ]);
    if (!ready) return failure(503);
    const items = lines.flatMap(({ sku, cents, quantity }, index) => {
      const product = products[index];
      return product && product.cents === cents && product.available >= quantity
        ? [{ sku, productName: product.name, quantity, unitPrice: (cents / 100).toFixed(2) }] : [];
    });
    if (items.length !== lines.length) return failure(409);
    const result = await crm<{ data: { externalId: string } }>("orders", {
      checkout: true, body: {
        currency: "EUR", externalId: id, stockCheck: "strict", customer,
        delivery: { method: "courier", cod: false },
        items: settings.shippingCents ? [...items, {
          productName: copy[locale].shippingFee, quantity: 1, unitPrice: (settings.shippingCents / 100).toFixed(2),
        }] : items,
        shippingThresholdAmount: (lines.reduce((sum, line) => sum + line.cents * line.quantity, 0) / 100).toFixed(2),
        notes: `Italino Europe · IT · ${locale} · Stripe · ${settings.policies[locale].terms}`,
      },
    });
    if (result?.data?.externalId !== id) return failure(503);
    let payment: string | undefined;
    try {
      const status = await orderStatus(id);
      if (!status.paid && !status.cancelled) payment = await paymentLink(id, locale, settings);
    } catch { /* Замовлення вже збережено, оплату можна відкрити зі сторінки замовлення. */ }
    return Response.json({ order: `/${locale}/order/${id}`, payment }, { status: 201 });
  } catch (error) {
    return failure(error instanceof CrmError && error.status === 409 ? 409 : 503);
  }
}
