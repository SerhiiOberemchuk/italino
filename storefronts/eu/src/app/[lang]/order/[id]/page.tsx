import Link from "next/link";
import { notFound } from "next/navigation";
import { CrmError } from "../../../../lib/catalog";
import { checkoutSettings } from "../../../../lib/checkout-settings";
import { copy, isLocale } from "../../../../lib/messages";
import { orderIdPattern, orderStatus } from "../../../../lib/orders";
import { ConfirmOrder } from "../../../../components/bag";

export const dynamic = "force-dynamic";
export const metadata = { title: "Italino Europe" };

export default async function OrderPage({ params }: { params: Promise<{ lang: string; id: string }> }) {
  const { lang, id } = await params;
  if (!isLocale(lang) || !orderIdPattern.test(id) || !checkoutSettings()) notFound();
  const t = copy[lang];
  let status: Awaited<ReturnType<typeof orderStatus>> | undefined;
  try {
    status = await orderStatus(id);
  } catch (error) {
    if (error instanceof CrmError && error.status === 404) notFound();
  }
  return <main className="wrap spacing"><div className="summary">
    {status && <ConfirmOrder id={id} cancelled={status.cancelled} />}
    <h1>{t.received}</h1>
    <p>{status ? status.cancelled ? t.cancelled : status.paid ? t.paid : t.pending : t.error}</p>
    {status && !status.paid && !status.cancelled &&
      <form method="post" action={`/api/payment/${lang}/${id}`} className="notice">
        <button type="submit" className="button">{t.retryPayment}</button>
      </form>}
    {(!status || (!status.paid && !status.cancelled)) &&
      <p className="notice"><a href={`/${lang}/order/${id}`}>{t.retry}</a></p>}
    <p className="notice"><Link href={`/${lang}#collection`}>{t.back}</Link></p>
  </div></main>;
}
