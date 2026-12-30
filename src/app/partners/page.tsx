import type { Metadata } from "next";
import Link from "next/link";
import { ObriymMark } from "@/components/brand/obriym-mark";
import styles from "../legal/legal.module.css";
import partner from "./partners.module.css";

export const metadata: Metadata = {
  title: "Наші партнери",
  description: "Як Italino обробляє замовлення, приймає оплату через RozetkaPay і доставляє покупки Новою поштою. Куди звернутися щодо вашого замовлення.",
  alternates: { canonical: "/partners" },
};

export default function PartnersPage() {
  return (
    <main className={`wrap ${styles.page} ${partner.page}`}>
      <header className={styles.hero}>
        <p className="eyebrow">Italino</p>
        <h1>Наші партнери</h1>
      </header>

      <div className={styles.content}>
        <section className={styles.section}>
          <h2>Ваше замовлення</h2>
          <p>
            <a className={partner.brand} href="https://obriym-crm.com/">
              <ObriymMark width={18} height={18} /> Obriym CRM
            </a>{" "}
            (Обріум СРМ) допомагає команді Italino вести облік товарів і замовлень. Коли ви називаєте номер замовлення,
            ми можемо перевірити його склад і статус оплати.
          </p>
        </section>

        <section className={styles.section}>
          <h2>Оплата через RozetkaPay</h2>
          <p>
            Карткою ви платите на захищеній сторінці RozetkaPay (ТОВ «РОЗЕТКА ПЕЙ»).
            Після оплати перевірте статус на сторінці свого замовлення.
          </p>
          <p><Link href="/legal/payment">Способи й умови оплати</Link></p>
        </section>

        <section className={styles.section}>
          <h2>Доставка Новою поштою</h2>
          <p>
            Ми привозимо товари зі складу в Мілані. В Україні Нова пошта доставляє посилку
            до відділення або поштомата, який ви вибрали під час оформлення.
          </p>
          <p><Link href="/delivery">Графік поставок і вартість доставки</Link></p>
        </section>

        <section className={styles.section}>
          <h2>Маєте запитання про покупку?</h2>
          <p>
            <Link href="/contacts">Зверніться до команди Italino</Link> й укажіть номер замовлення.
            Ми допоможемо з оплатою, доставкою або <Link href="/returns">поверненням товару</Link>.
          </p>
        </section>
      </div>
    </main>
  );
}
