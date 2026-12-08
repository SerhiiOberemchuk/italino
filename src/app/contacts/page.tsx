import type { Metadata } from "next";
import { Suspense } from "react";
import { SellerDetails } from "@/components/legal/seller-details";
import { getCustomerAccount } from "@/lib/crm/catalog";
import { STORE } from "@/lib/store";
import styles from "../legal/legal.module.css";

export const metadata: Metadata = { title: "Контакти та реквізити продавця", description: "Контакти й офіційні реквізити продавця інтернет-магазину Italino." };

/**
 * Двері для компаній: заявка на оптову співпрацю подається з особистого
 * кабінету. Розділ є лише поки CRM віддає його адресу — без неї сторінка така
 * сама, як була.
 */
async function WholesaleSection() {
  const { businessUrl } = await getCustomerAccount();
  if (!businessUrl) return null;
  return (
    <section className={styles.section}>
      <h2>Оптовим клієнтам</h2>
      <p>
        Купуєте для компанії? Увійдіть в особистий кабінет і подайте заявку на оптову співпрацю: там видно, на якому
        вона етапі, а після схвалення звідти відкривається оптовий кабінет із цінами, замовленнями й документами.
      </p>
      <p>
        <a href={businessUrl}>Подати заявку в кабінеті</a>
      </p>
    </section>
  );
}

export default function Page() {
  return (
    <main className={`wrap ${styles.page}`}>
      <header className={styles.hero}>
        <p className="eyebrow">Italino</p>
        <h1>Контакти та реквізити</h1>
        <p className={styles.updated}>Звернення щодо замовлень, оплати, доставки та повернення</p>
      </header>

      <div className={styles.content}>
        <section className={styles.section}>
          <h2>Продавець</h2>
          <SellerDetails />
        </section>

        <section className={styles.section}>
          <h2>Як звернутися</h2>
          <p>
            Телефон: <a href={STORE.phoneHref}>{STORE.phone}</a>
            <br />
            E-mail: <a href={`mailto:${STORE.email}`}>{STORE.email}</a>
          </p>
          <p>
            Працюємо {STORE.hours}. У зверненні про замовлення вкажіть його номер. Листи на e-mail приймаємо
            цілодобово й відповідаємо в робочий час.
          </p>
        </section>

        <Suspense fallback={null}>
          <WholesaleSection />
        </Suspense>

        <section className={styles.section}>
          <h2>Оплата</h2>
          <p>
            Одержувачем коштів за товари є {STORE.legalName}. Оплата карткою здійснюється на захищеній платіжній
            сторінці сервісу RozetkaPay. Рахунок продавця відкритий в АТ «ПУМБ»; реквізити для безготівкового переказу
            надаються у рахунку або погодженому договорі.
          </p>
        </section>

        <section className={styles.section}>
          <h2>Партнери</h2>
          <ul>
            <li>
              <a href="https://obriym-crm.com" target="_blank" rel="noopener">Obriym CRM</a> — технологічний партнер:
              облік замовлень, товарів і статусів оплати;
            </li>
            <li>RozetkaPay (ТОВ «РОЗЕТКА ПЕЙ») — прийом онлайн-платежів;</li>
            <li>Нова Пошта — доставка замовлень по Україні.</li>
          </ul>
        </section>
      </div>
    </main>
  );
}
