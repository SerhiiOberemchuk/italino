import { orderIdPattern, type CartQuote } from "../../../lib/cart";
import { readVariants } from "../../../lib/catalog";
import { checkoutSettings } from "../../../lib/checkout-settings";
import { isLocale } from "../../../lib/messages";
import { recoverOrder, stripeReady } from "../../../lib/orders";

function reply(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  let input: Record<string, unknown>;
  try {
    const text = await request.text();
    if (text.length > 10_000) return reply({}, 413);
    input = JSON.parse(text);
  } catch { return reply({}, 400); }
  const { locale, skus, pendingId } = input ?? {};
  if (typeof locale !== "string" || !isLocale(locale) || !Array.isArray(skus)
    || skus.length > 40 || !skus.every((sku) => typeof sku === "string" && sku.length <= 120)
    || (pendingId !== undefined && (typeof pendingId !== "string" || !orderIdPattern.test(pendingId)))) {
    return reply({}, 400);
  }
  const settings = checkoutSettings();
  try {
    if (pendingId) {
      if (!settings) return reply({}, 503);
      const previous = await recoverOrder(pendingId, locale);
      if (previous) return reply(previous);
    }
    if (!skus.length) return reply({ variants: [] });
    const [{ variants, failed }, ready] = await Promise.all([
      readVariants([...new Set<string>(skus)], locale, true),
      settings ? stripeReady() : false,
    ]);
    if (failed || ready === null) return reply({}, 503);
    return reply({
      variants: variants.map(({ sku, name, cents, color, images, available }) =>
        ({ sku, name, cents, color, image: images[0], available })),
      checkout: settings && ready ? {
        seller: settings.seller, shippingCents: settings.shippingCents,
        delivery: settings.delivery[locale], policies: settings.policies[locale],
      } : undefined,
    } satisfies CartQuote);
  } catch { return reply({}, 503); }
}
