"use client";

import type { Route } from "next";
import Image from "next/image";
import Link from "next/link";
import { Suspense, use, useEffect, useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { QuantityField } from "./quantity-field";
import { useCartStore, type CartItem } from "@/lib/cart";
import { lineKopecks, merchandiseTotal, reconcileLines } from "./reconcile";
import { useDeliveryRate } from "./use-delivery-rate";
import { LOW_STOCK_THRESHOLD } from "@/lib/catalog/variants";
import { formatExactPrice as formatPrice } from "@/lib/format";
import { italyDeliveryCharge } from "@/lib/shipping/italy";
import { amountToFreeShipping } from "@/lib/shipping/free-shipping";
import styles from "@/app/shop.module.css";

/**
 * Кошик до того, як його прочитали з localStorage: рядки й суми — заготовки,
 * сталі підписи підсумку — текстом. Два рядки — найчастіший розмір кошика.
 */
function CartSkeleton() {
  return (
    <div className={styles.cartLayout} aria-hidden="true">
      <section className={styles.lines}>
        {[0, 1].map((index) => (
          <div className={styles.line} key={index}>
            <div className={styles.lineImage}><Skeleton variant="block" className={styles.lineImageSkeleton} /></div>
            <div>
              <p className={styles.lineName}><Skeleton width="78%" /></p>
              <p className={styles.lineMeta}><Skeleton width="52%" /></p>
              <div className={styles.qty}><Skeleton variant="block" width={98} height={30} /></div>
            </div>
            <strong><Skeleton width="4em" /></strong>
          </div>
        ))}
      </section>

      <aside className={styles.summary}>
        <h2>Ваше замовлення</h2>
        <div className={styles.summaryRow}><span>Товари</span><strong><Skeleton width="4.5em" /></strong></div>
        <div className={styles.summaryRow}><span>Доставка з Італії</span><span><Skeleton width="8em" /></span></div>
        <div className={`${styles.summaryRow} ${styles.summaryTotal}`}>
          <span>Разом</span><strong><Skeleton width="4.5em" /></strong>
        </div>
        <Skeleton variant="round" className={styles.summaryAction} height={50} />
      </aside>
    </div>
  );
}

type CartProps = { threshold: Promise<number | null> };

function DeliverySkeleton() {
  return (
    <>
      <div className={styles.summaryRow}><span>Доставка з Італії</span><Skeleton width="6em" /></div>
      <div className={`${styles.summaryRow} ${styles.summaryTotal}`}><span>Разом</span><Skeleton width="6em" /></div>
    </>
  );
}

function CartDelivery({ items, threshold, total }: CartProps & { items: CartItem[]; total: number }) {
  const freeShippingFrom = use(threshold);
  const eurRate = useDeliveryRate(freeShippingFrom === null || total < freeShippingFrom);
  if (eurRate === undefined) return <DeliverySkeleton />;
  const delivery = italyDeliveryCharge(items, total, eurRate, freeShippingFrom);
  return (
    <>
      <div className={styles.summaryRow}>
        <span>Доставка з Італії</span>
        <strong>{delivery === null ? "Тимчасово недоступна" : delivery === 0 ? "Безкоштовно" : formatPrice(delivery, "UAH")}</strong>
      </div>
      {freeShippingFrom !== null && total < freeShippingFrom ? <p className={styles.lineMeta}>Ще {formatPrice(amountToFreeShipping(total, freeShippingFrom), "UAH")} у товарах — і доставка буде безкоштовною.</p> : null}
      <p className={styles.lineMeta}>{delivery === 0 ? "Доставку з Італії та Новою поштою оплачує магазин." : "1,50 €/кг, мінімум 7 €. Доставка Новою поштою оплачена магазином."}</p>
      <div className={`${styles.summaryRow} ${styles.summaryTotal}`}>
        <span>Разом</span><strong>{delivery === null ? "—" : formatPrice(total + delivery, "UAH")}</strong>
      </div>
    </>
  );
}

export function CartPage({ threshold }: CartProps) {
  const hydrated = useCartStore((state) => state.hydrated);
  const items = useCartStore((state) => state.items);
  const setItems = useCartStore((state) => state.setItems);
  const setQuantity = useCartStore((state) => state.setQuantity);
  const [validationMessage, setValidationMessage] = useState("");
  const total = merchandiseTotal(items);

  /*
   * Звірка цін і залишків один раз після регідрації. Поточні рядки читаємо
   * через getState(), а не з підписки: інакше будь-яка зміна кількості
   * перезапустила б ефект і обірвала запит, що вже в дорозі.
   */
  useEffect(() => {
    if (!hydrated) return;
    const current = useCartStore.getState().items;
    if (!current.length) return;

    const controller = new AbortController();
    fetch("/api/cart", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: current.map(({ sku, quantity, href, weight }) => ({ sku, quantity, href, weight })) }),
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const result = await response.json() as { items: typeof current };
        if (controller.signal.aborted) return;
        const latest = useCartStore.getState().items;
        const next = reconcileLines(current, latest, result.items);
        if (next.items.some((item, index) => item !== latest[index]) || next.items.length !== latest.length) {
          setItems(next.items);
        }
        setValidationMessage(next.changed ? "Кошик оновлено за актуальними цінами й залишками." : "");
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setValidationMessage("Не вдалося оновити ціни. Остаточна перевірка буде перед замовленням.");
      });

    return () => controller.abort();
  }, [hydrated, setItems]);

  if (!hydrated) return <CartSkeleton />;

  if (!items.length) {
    return (
      <div className={styles.success}>
        <h1>Кошик порожній</h1>
        <p>Оберіть товари в каталозі — вони збережуться тут.</p>
        <Link className={styles.primary} href="/catalog">Перейти до каталогу</Link>
      </div>
    );
  }

  return (
    <div className={styles.cartLayout}>
      <section className={styles.lines}>
        {validationMessage ? <p className={styles.notice} role="status">{validationMessage}</p> : null}
        {items.map((item) => {
          const href = (item.href ?? `/catalog?q=${encodeURIComponent(item.sku)}`) as Route;
          const max = item.maxQuantity;
          return (
            <article className={styles.line} key={item.sku}>
              <Link href={href} className={styles.lineImage} aria-label={`Перейти до товару: ${item.name}`}>
                {item.image ? <Image src={item.image} alt="" fill sizes="88px" /> : null}
              </Link>
              <div>
                <h2><Link className={styles.productLink} href={href}>{item.name}</Link></h2>
                <p className={styles.lineMeta}>
                  {[item.color, item.size, `SKU ${item.sku}`].filter(Boolean).join(" · ")}
                </p>
                {max !== null && max !== undefined && max <= LOW_STOCK_THRESHOLD ? <p className={styles.stockNote}>Залишилось {max} шт.</p> : null}
                <QuantityField value={item.quantity} max={max} label={`Кількість: ${item.name}`}
                  onChange={(quantity) => setQuantity(item.sku, quantity)} />
                <button className={styles.remove} type="button" onClick={() => setQuantity(item.sku, 0)}>
                  Видалити
                </button>
              </div>
              <strong>{formatPrice(lineKopecks(item) / 100, item.currency)}</strong>
            </article>
          );
        })}
      </section>

      <aside className={styles.summary}>
        <h2>Ваше замовлення</h2>
        <div className={styles.summaryRow}><span>Товари</span><strong>{formatPrice(total, "UAH")}</strong></div>
        <Suspense fallback={<DeliverySkeleton />}>
          <CartDelivery items={items} threshold={threshold} total={total} />
        </Suspense>
        <Link className={styles.primary} href="/checkout">Оформити замовлення</Link>
      </aside>
    </div>
  );
}
