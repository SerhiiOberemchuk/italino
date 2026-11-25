import { notFound } from "next/navigation";
import { Cart } from "../../../components/cart";
import { catalog } from "../../../lib/catalog";
import { checkoutSettings } from "../../../lib/checkout-settings";
import { copy, isLocale } from "../../../lib/messages";
import { stripeReady } from "../../../lib/orders";

type Props = { params: Promise<{ lang: string }> };
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Props) {
  const { lang } = await params;
  return isLocale(lang) ? { title: copy[lang].cart } : {};
}

export default async function CartPage({ params }: Props) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const settings = checkoutSettings();
  const [models, ready] = await Promise.all([catalog(lang), settings ? stripeReady() : false]);
  return <main className="wrap spacing"><Cart locale={lang} variants={models.flatMap(({ variants }) => variants)}
    checkout={settings && ready ? {
      seller: settings.seller, shippingCents: settings.shippingCents,
      delivery: settings.delivery[lang], policies: settings.policies[lang],
    } : undefined} /></main>;
}
