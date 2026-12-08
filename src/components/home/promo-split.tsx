import Image from "next/image";
import Link from "next/link";
import styles from "./promo-split.module.css";

type Props = {
  saleImage: string | null;
  businessImage: string | null;
  /** Найбільша знижка в каталозі, %; null — акційних моделей зараз немає. */
  maxDiscount: number | null;
};

export function PromoSplit({ saleImage, maxDiscount }: Props) {
  return (
    <section className={`wrap ${styles.section}`} aria-label="Sale та пропозиція для бізнесу">
      <div className={styles.grid}>
        <Link href="/catalog?discounted=true" className={`${styles.tile} ${styles.tileSale}`}>
          <div className={styles.copy}>
            <p className={`eyebrow ${styles.eyebrow}`}>Вигідні пропозиції</p>
            <h3>{maxDiscount ? `Sale до −${maxDiscount}%` : "Sale"}</h3>
            <p className={styles.text}>
              Товари з актуальними знижками. Обирайте потрібну модель і перевіряйте
              наявність перед замовленням.
            </p>
            <span className={`btn btn--ghost ${styles.btn}`}>Переглянути Sale</span>
          </div>
          {saleImage ? (
            <div className={styles.img} aria-hidden="true">
              <Image src={saleImage} alt="" fill sizes="280px" />
            </div>
          ) : null}
        </Link>

        <Link href="/contacts" className={`${styles.tile} ${styles.tileBusiness}`}>
          <div className={styles.copy}>
            <p className={`eyebrow ${styles.eyebrow}`}>Для бізнесу</p>
            <h3>Мерч для команди й клієнтів</h3>
            <p className={styles.text}>
              Від 50 штук — оптова ціна. Підберемо моделі під ваш бюджет і дедлайн,
              нанесення логотипа — за запитом.
            </p>
            <span className={`btn btn--ghost ${styles.btn}`}>Отримати пропозицію</span>
          </div>
          <div className={`${styles.img} ${styles.businessImage}`} aria-hidden="true">
            <Image src="/business-kit.webp" alt="" fill sizes="(max-width: 767px) 100vw, 30vw" />
          </div>
        </Link>
      </div>
    </section>
  );
}
