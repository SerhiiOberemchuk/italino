import {
  CreditCardIcon,
  PackageIcon,
  RefreshIcon,
  TruckIcon,
} from "@/components/ui/icons";
import styles from "./why-italino.module.css";

// Тексти переваг — припущення до підтвердження (docs/PROJECT.md → Відкриті питання).
const ITEMS = [
  {
    icon: PackageIcon,
    title: "Напряму зі складу в Мілані",
    text: "Без перекупників і пересилань: самі забираємо ваше замовлення й веземо в Україну. Статус видно на кожному етапі.",
  },
  {
    icon: CreditCardIcon,
    title: "Ціна в гривнях без сюрпризів",
    text: "Вартість доставки з Італії показуємо окремо в кошику. Доставку Новою поштою оплачуємо ми.",
  },
  {
    icon: TruckIcon,
    title: "Від однієї штуки до партії",
    text: "Один рюкзак для себе чи п’ятдесят для команди — від 50 штук діють оптові ціни.",
  },
  {
    icon: RefreshIcon,
    title: "14 днів на обмін і повернення",
    text: "Не підійшов колір чи розмір — обміняємо або повернемо кошти протягом 14 днів з моменту отримання.",
  },
];

export async function WhyItalino() {
  return (
    <section className={styles.section} aria-labelledby="why-title">
      <div className="wrap">
        <div className="section-head">
          <div>
            <p className="eyebrow">Чому Italino</p>
            <h2 id="why-title" className="section-title">
              Замовити з Мілана — так само просто, як у сусідньому магазині
            </h2>
          </div>
        </div>

        <ul className={styles.grid}>
          {ITEMS.map((item) => (
            <li key={item.title} className={styles.item}>
              <span className={styles.icon} aria-hidden="true">
                <item.icon />
              </span>
              <h3>{item.title}</h3>
              <p>
                {item.text}
              </p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
