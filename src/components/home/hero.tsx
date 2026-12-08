import Image from "next/image";
import Link from "next/link";
import { ArrowRightIcon } from "@/components/ui/icons";
import type { HomeCategory } from "@/lib/catalog/categories";
import styles from "./hero.module.css";

type Props = {
  showcase: readonly (HomeCategory & { image: string })[];
  modelCount: number | null;
};

export function Hero({ modelCount }: Props) {
  return (
    <section className={styles.hero} aria-labelledby="hero-title">
      <div className={styles.media}>
        <Image src="/hero-oberem.webp" alt="" fill priority sizes="(max-width: 1023px) 100vw, 64vw" />
        <Link href="/contacts" className={styles.card}>
          <span className={styles.cardImage}><Image src="/customize-card-tee.webp" alt="" fill sizes="140px" /></span>
          <span className={styles.cardText}><strong>Мерч для бізнесу</strong><span>За запитом</span></span>
          <span className={styles.cardArrow}><ArrowRightIcon /></span>
        </Link>
      </div>
      <div className={`wrap ${styles.inner}`}>
        <div className={styles.copy}>
          <p className={styles.eyebrow}>Речі з Італії для кожного дня</p>
          <h1 id="hero-title" className={styles.title}>Стильні речі для <em>щоденних моментів</em>.</h1>
          <p className={styles.lead}>Сумки, рюкзаки, пляшки та інші практичні знахідки. Замовляйте онлайн — доставимо зі складу в Мілані в Україну.</p>
          <div className={styles.ctas}>
            <Link href="/catalog" className="btn btn--primary">Обрати в каталозі <ArrowRightIcon /></Link>
            <Link href="/delivery" className="btn btn--ghost">Про доставку</Link>
          </div>
          {modelCount ? <p className={styles.count}>У каталозі {modelCount} моделей</p> : null}
        </div>
      </div>
    </section>
  );
}
