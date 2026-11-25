import Link from "next/link";
import { notFound } from "next/navigation";
import { Product } from "../../../../components/product";
import { assortment } from "../../../../lib/assortment";
import { productVariant } from "../../../../lib/catalog";
import { copy, isLocale } from "../../../../lib/messages";

type Props = { params: Promise<{ lang: string; id: string }> };
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Props) {
  const { lang, id } = await params;
  const model = assortment.find((entry) => entry.id === id);
  return isLocale(lang) && model ? { title: model.names[lang] } : {};
}

export default async function ProductPage({ params }: Props) {
  const { lang, id } = await params;
  const model = assortment.find((entry) => entry.id === id);
  if (!model || !isLocale(lang)) notFound();
  const variants = (await Promise.allSettled(model.skus.map((sku) => productVariant(sku, lang))))
    .flatMap((result) => result.status === "fulfilled" && result.value ? [result.value] : []);
  return <main className="wrap spacing">
    <Link href={`/${lang}#collection`}>{copy[lang].back}</Link>
    {variants.length ? <Product locale={lang} variants={variants} /> : <p className="notice">{copy[lang].emptyCatalog}</p>}
  </main>;
}
