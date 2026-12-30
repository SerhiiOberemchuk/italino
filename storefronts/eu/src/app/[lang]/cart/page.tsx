import { notFound } from "next/navigation";
import { Cart } from "../../../components/cart";
import { copy, isLocale } from "../../../lib/messages";

type Props = { params: Promise<{ lang: string }> };

export async function generateMetadata({ params }: Props) {
  const { lang } = await params;
  return isLocale(lang) ? { title: copy[lang].cart } : {};
}

export default async function CartPage({ params }: Props) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  return <main className="wrap spacing"><Cart locale={lang} /></main>;
}
