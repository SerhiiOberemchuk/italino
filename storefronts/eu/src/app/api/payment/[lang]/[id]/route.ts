import { checkoutSettings } from "../../../../../lib/checkout-settings";
import { isLocale } from "../../../../../lib/messages";
import { orderIdPattern, orderStatus, paymentLink, stripeReady } from "../../../../../lib/orders";

export async function POST(request: Request, { params }: { params: Promise<{ lang: string; id: string }> }) {
  const settings = checkoutSettings();
  const { lang, id } = await params;
  if (!settings || !isLocale(lang) || !orderIdPattern.test(id)) return new Response(null, { status: 404 });
  if (request.headers.get("origin") !== settings.siteUrl) return new Response(null, { status: 403 });
  const orderPage = `${settings.siteUrl}/${lang}/order/${id}`;
  try {
    const status = await orderStatus(id);
    if (!status.paid && !status.cancelled && await stripeReady()) {
      return Response.redirect(await paymentLink(id, lang, settings) ?? orderPage, 303);
    }
  } catch { /* Залишаємо покупцеві доступ до сторінки замовлення. */ }
  return Response.redirect(orderPage, 303);
}
