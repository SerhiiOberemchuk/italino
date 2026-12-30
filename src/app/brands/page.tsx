import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { ArrowRightIcon } from "@/components/ui/icons";
import { brandLinks } from "@/lib/catalog/brands";
import { getBrandPreview, getStoreBrands } from "@/lib/crm/catalog";
import styles from "./page.module.css";

export const metadata: Metadata = {
  title: "Бренди",
  description: "Бренди одягу та аксесуарів Italino. Обирайте моделі з нашого каталогу.",
  alternates: { canonical: "/brands" },
};

function modelCount(count: number) {
  const last = count % 10;
  const suffix = count % 100 >= 11 && count % 100 <= 14 ? "моделей" : last === 1 ? "модель" : last >= 2 && last <= 4 ? "моделі" : "моделей";
  return `${count} ${suffix}`;
}

async function Preview({ items, name, first }: {
  items: ReturnType<typeof getBrandPreview>; name: string; first: boolean;
}) {
  const cards = await items;
  if (!cards.length) return <span className={styles.monogram}>{name.charAt(0)}</span>;
  return cards.map((product, index) => (
    <div className={styles.product} key={product.id}>
      <Image src={product.image!} alt="" fill sizes="(max-width: 700px) 42vw, 23vw"
        className={styles.productImage} preload={first && index === 0} />
    </div>
  ));
}

async function BrandCollection() {
  let brands;
  try {
    brands = await getStoreBrands();
  } catch {
    // Do not cache a temporary CRM outage as an empty collection.
    await connection();
    try { brands = await getStoreBrands(); } catch {
      return <p className={styles.notice}>Не вдалося завантажити бренди. Спробуйте оновити сторінку.</p>;
    }
  }
  if (!brands.length) return <p className={styles.notice}>Незабаром тут з’являться бренди нашого каталогу.</p>;

  const previews = brands.map((brand) => getBrandPreview(brand.id));
  const links = brandLinks(brands);

  return (
    <>
      <div className={styles.collectionHeading}>
        <div><p className={styles.kicker}>НАША ДОБІРКА</p><h2>Знайдіть свій бренд<span>.</span></h2></div>
        <p>Оберіть бренд, щоб переглянути його моделі, кольори та розміри.</p>
      </div>
      <ul className={styles.grid}>
        {links.map((brand, index) => (
          <li key={brand.id}>
            <Link href={brand.href} className={styles.card} aria-label={`${brand.name} — ${modelCount(brand.modelCount)}`}>
              <div className={styles.visual}>
                <div className={styles.cardTop}><span>ITALINO / БРЕНДИ</span><span>{String(index + 1).padStart(2, "0")}</span></div>
                <div className={styles.products} aria-hidden="true">
                  <Suspense fallback={<span className={styles.monogram}>{brand.name.charAt(0)}</span>}>
                    <Preview items={previews[index]} first={index === 0} name={brand.name} />
                  </Suspense>
                </div>
                {brand.image ? <div className={styles.logo}><Image src={brand.image} alt="" fill sizes="120px" /></div> : null}
              </div>
              <div className={styles.cardInfo}>
                <div><p className={styles.count}>{modelCount(brand.modelCount)}</p><h3>{brand.name}</h3></div>
                <span className={styles.arrow} aria-hidden="true"><ArrowRightIcon /></span>
              </div>
              <div className={styles.cardFooter}><span>Переглянути моделі</span><span>↗</span></div>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

export default function BrandsPage() {
  return (
    <main className={styles.page}>
      <div className="wrap">
        <div className={styles.breadcrumb}><Link href="/">Головна</Link><span>/</span><span>Бренди</span></div>
        <div className={styles.hero}>
          <div><p className={styles.kicker}>КАТАЛОГ ITALINO <span>✳</span> БРЕНДИ</p><h1>Різні бренди.<br /><span>Ваш вибір.</span></h1></div>
          <div className={styles.heroAside}><p>Бренди, представлені в Italino — від базових речей до аксесуарів для щодня.</p><a href="#collection">До брендів <span>↓</span></a></div>
        </div>
        <section id="collection" className={styles.collection} aria-label="Бренди каталогу">
          <Suspense fallback={<p className={styles.notice}>Завантажуємо бренди…</p>}><BrandCollection /></Suspense>
        </section>
        <div className={styles.bottom}><div><p className={styles.kicker}>ЩЕ НЕ ВИЗНАЧИЛИСЯ?</p><h2>Почніть із каталогу.</h2><p>Усі моделі, кольори й розміри — в одному місці.</p></div><Link href="/catalog">Переглянути каталог <ArrowRightIcon /></Link></div>
      </div>
    </main>
  );
}
