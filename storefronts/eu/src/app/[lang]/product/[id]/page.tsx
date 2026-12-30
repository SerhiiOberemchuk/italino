import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Product } from "../../../../components/product";
import { assortment } from "../../../../lib/assortment";
import { readVariants } from "../../../../lib/catalog";
import { copy, isLocale } from "../../../../lib/messages";

type Props = { params: Promise<{ lang: string; id: string }> };

export async function generateMetadata({ params }: Props) {
  const { lang, id } = await params;
  const model = assortment.find((entry) => entry.id === id);
  return isLocale(lang) && model ? { title: model.names[lang] } : {};
}

export default async function ProductPage({ params }: Props) {
  const { lang, id } = await params;
  const model = assortment.find((entry) => entry.id === id);
  if (!model || !isLocale(lang)) notFound();
  await connection();
  const { variants, failed } = await readVariants(model.skus, lang);
  return <main className="wrap spacing">
    <Link href={`/${lang}#collection`}>{copy[lang].back}</Link>
    {failed && <p role="alert">{copy[lang].loadError} <a href={`/${lang}/product/${id}`}>{copy[lang].retry}</a></p>}
    {variants.length ? <Product locale={lang} variants={variants} /> : !failed && <p className="notice">{copy[lang].emptyCatalog}</p>}
  </main>;
}
