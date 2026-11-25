import Link from "next/link";
import { notFound } from "next/navigation";
import { catalog } from "../../lib/catalog";
import { copy, isLocale, money } from "../../lib/messages";
import { Photo } from "../../components/photo";

export const dynamic = "force-dynamic";

export default async function Home({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const t = copy[lang];
  const models = await catalog(lang);
  const featured = models.flatMap(({ variants }) => variants).find(({ images }) => images.length);
  return <main className="wrap">
    <section className="hero">
      <div className="hero-copy"><h1>{t.headline}</h1><p>{t.intro}</p><a className="button" href="#collection">{t.browse}</a></div>
      {featured && <div className="hero-photo"><Photo src={featured.images[0]} alt={featured.name} sizes="(max-width: 768px) 96vw, 50vw" priority /></div>}
    </section>
    <section id="collection" aria-labelledby="collection-title">
      <h2 className="section-title" id="collection-title">{t.collection}</h2>
      {models.length ? <div className="grid">{models.map(({ id, name, variants }) => {
        const prices = variants.map(({ cents }) => cents);
        const photo = variants.find(({ images }) => images.length)?.images[0];
        return <Link className="card" href={`/${lang}/product/${id}`} key={id}>
          <Photo src={photo} alt="" sizes="(max-width: 768px) 47vw, 31vw" />
          <div className="card-copy">
            <h3>{name}</h3><p>{Math.min(...prices) !== Math.max(...prices) && `${t.from} `}{money(Math.min(...prices), lang)}</p>
            {!variants.some(({ available }) => available) && <p>{t.soldOut}</p>}
          </div>
        </Link>;
      })}</div> : <p>{t.emptyCatalog}</p>}
    </section>
  </main>;
}
