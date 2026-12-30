"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { formatDateTime, formatExactPrice } from "@/lib/format";
import type { StoreOrderStatus } from "@/lib/crm/orders";
import { trackAdsConversion, trackEvent } from "@/lib/analytics";
import { trackPurchaseOnce } from "@/lib/purchase-event";
import { STORE } from "@/lib/store";
import styles from "./order-status.module.css";

type Props = { initialOrder: StoreOrderStatus; freeShipping: boolean };

const orderCopy = {
  pending: { label: "Замовлення прийнято", text: "Ми отримали ваше замовлення." },
  confirmed: { label: "Замовлення підтверджено", text: "Замовлення підтверджено та додано до найближчої поставки." },
  processing: { label: "Комплектуємо замовлення", text: "Готуємо товари на складі в Італії." },
  ready_to_ship: { label: "Готове до відправлення", text: "Ми зібрали замовлення та готуємо його до передачі перевізнику." },
  shipped: { label: "Замовлення відправлено", text: "Замовлення вже в дорозі. Дані відправлення з’являться після передачі перевізнику." },
  delivered: { label: "Замовлення отримано", text: "Дякуємо за покупку в Italino." },
  cancelled: { label: "Замовлення скасовано", text: "Якщо це сталося помилково, зв’яжіться з нами." },
  refunded: { label: "Кошти повернено", text: "Повернення погоджено. Строк зарахування залежить від вашого банку." },
  unknown: { label: "Стан замовлення уточнюється", text: "Оновіть сторінку пізніше або зверніться до нас." },
} satisfies Record<StoreOrderStatus["orderStatus"], { label: string; text: string }>;

const paymentCopy = {
  pending: "Очікуємо оплату",
  paid: "Оплату отримано",
  failed: "Оплату не завершено",
  refunded: "Кошти повернено",
  partially_refunded: "Частину коштів повернено",
  partially_paid: "Оплачено частково",
  authorized: "Банк підтверджує оплату",
  unknown: "Стан оплати уточнюється",
} satisfies Record<StoreOrderStatus["paymentStatus"], string>;

export function OrderStatus({ initialOrder, freeShipping }: Props) {
  const [order, setOrder] = useState(initialOrder);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [failures, setFailures] = useState(0);
  const active = useRef<AbortController | null>(null);
  const sent = useRef<string | null>(null);

  useEffect(() => () => {
    active.current?.abort();
    active.current = null;
  }, []);

  const refresh = useCallback(async () => {
    if (active.current) return;
    const request = new AbortController();
    active.current = request;
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/orders/${encodeURIComponent(order.orderId)}`, { cache: "no-store", signal: request.signal });
      const result = await response.json() as StoreOrderStatus & { error?: string };
      if (request.signal.aborted) return;
      if (!response.ok) throw new Error(result.error ?? "Не вдалося оновити стан замовлення.");
      if (result.orderId !== order.orderId) throw new Error("Не вдалося перевірити замовлення.");
      setFailures(0);
      setOrder(result);
    } catch (reason) {
      if (request.signal.aborted) return;
      setFailures((count) => Math.min(4, count + 1));
      setError(reason instanceof Error ? reason.message : "Не вдалося оновити стан замовлення.");
    } finally {
      if (active.current === request) {
        active.current = null;
        setLoading(false);
      }
    }
  }, [order.orderId]);

  useEffect(() => {
    if (loading || ["cancelled", "refunded", "delivered"].includes(order.orderStatus)) return;
    const base = ["pending", "authorized"].includes(order.paymentStatus) ? 15_000 : 60_000;
    const interval = Math.min(240_000, base * (2 ** failures));
    let timer: number | undefined;
    function schedule(delay: number) {
      window.clearTimeout(timer);
      if (!document.hidden) timer = window.setTimeout(() => { void refresh(); }, delay);
    }
    const visibilityChanged = () => schedule(failures ? interval : 0);
    schedule(interval);
    document.addEventListener("visibilitychange", visibilityChanged);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", visibilityChanged);
    };
  }, [order, loading, failures, refresh]);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(new URL(`/order/${encodeURIComponent(order.orderId)}`, window.location.origin).href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2_000);
    } catch {
      setError("Не вдалося скопіювати посилання. Збережіть адресу цієї сторінки.");
    }
  }

  async function pay() {
    if (active.current || !order.canPay) return;
    const request = new AbortController();
    active.current = request;
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/orders/${encodeURIComponent(order.orderId)}/payment-link`, { method: "POST", signal: request.signal });
      const result = await response.json() as { checkoutUrl?: string; error?: string };
      if (request.signal.aborted) return;
      if (!response.ok || !result.checkoutUrl) throw new Error(result.error ?? "Не вдалося підготувати оплату.");
      window.location.assign(result.checkoutUrl);
    } catch (reason) {
      if (request.signal.aborted) return;
      active.current = null;
      setError(reason instanceof Error ? reason.message : "Не вдалося підготувати оплату.");
      setLoading(false);
    }
  }

  // GA-скрипт вантажиться асинхронно, тож `purchase` ще кілька секунд пробуємо повторити.
  useEffect(() => {
    if (order.paymentStatus !== "paid" || sent.current === order.transactionId ||
      order.orderStatus === "cancelled" || order.orderStatus === "refunded") return;
    let storage: Storage | null = null;
    try { storage = window.localStorage; } catch { /* без сховища захист від повтору слабший */ }
    const send = () => {
      const result = trackPurchaseOnce(order, storage, trackEvent, trackAdsConversion);
      if (result === "retry") return false;
      sent.current = order.transactionId;
      return true;
    };
    if (send()) return;
    let attempts = 0;
    const timer = window.setInterval(() => {
      if (send() || ++attempts >= 10) window.clearInterval(timer);
    }, 1_000);
    return () => window.clearInterval(timer);
  }, [order]);

  const paid = order.paymentStatus === "paid";
  const canPay = order.canPay;
  // «До сплати» під сумою вже оплаченого замовлення читається як новий рахунок.
  const amountLabel = paid ? "Оплачено" : canPay ? "До сплати" : "Сума замовлення";
  const status = orderCopy[order.orderStatus] ?? orderCopy.unknown;
  return (
    <div className={styles.card} data-clarity-mask="True">
      <div className={styles.topline}>
        <p className="eyebrow">Статус замовлення</p>
        <button className={`${styles.refresh} ${styles.noPrint}`} type="button" onClick={() => void refresh()} disabled={loading}>{loading ? "Оновлюємо…" : "Оновити"}</button>
      </div>
      <h1>{status.label}</h1>
      <p className={styles.lead}>{status.text}</p>
      <div className={styles.payment} data-status={order.paymentStatus}>
        <span>Оплата</span>
        <strong>{order.orderStatus === "cancelled" && order.paymentStatus === "pending"
          ? "Оплата не потрібна" : paymentCopy[order.paymentStatus] ?? paymentCopy.unknown}</strong>
      </div>
      <dl className={styles.details}>
        <div><dt>Номер замовлення</dt><dd>{order.number ?? "Уточнюється"}</dd></div>
        <div><dt>Створено</dt><dd>{formatDateTime(order.createdAt)}</dd></div>
      </dl>
      {/* Після оплати блок працює як квитанція: її можна надрукувати або зберегти в PDF засобами браузера. */}
      <section className={styles.receipt} aria-labelledby="receipt-title">
        <div className={styles.receiptHead}>
          <h2 id="receipt-title">{paid ? "Квитанція про оплату" : "Склад замовлення"}</h2>
          {paid ? (
            <button className={`${styles.print} ${styles.noPrint}`} type="button" onClick={() => window.print()}>
              Зберегти PDF / Надрукувати
            </button>
          ) : null}
        </div>
        {order.items.length ? (
          <table className={styles.items}>
            <thead>
              <tr><th scope="col">Товар</th><th scope="col">Кількість і ціна</th><th scope="col">Сума</th></tr>
            </thead>
            <tbody>
              {order.items.map((item, index) => (
                <tr key={`${item.sku ?? item.name}-${index}`}>
                  <td>{item.name}{item.sku ? <small>Артикул {item.sku}</small> : null}</td>
                  <td>{item.quantity} × {formatExactPrice(item.unitPrice, order.currency)}</td>
                  <td>{formatExactPrice(item.total, order.currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
        <dl className={styles.details}>
          <div><dt>Доставка Новою Поштою</dt><dd>{order.shippingPayer === "shop" || (order.shippingPayer == null && freeShipping) ? "За рахунок магазину" : "За тарифами перевізника, при отриманні"}</dd></div>
          <div><dt>{amountLabel}</dt><dd>{formatExactPrice(Number(order.totalAmount), order.currency)}</dd></div>
          {order.paymentStatus === "partially_paid" && order.paidAmount !== null && order.remainingAmount !== null ? (
            <>
              <div><dt>Сплачено</dt><dd>{formatExactPrice(order.paidAmount, order.currency)}</dd></div>
              <div><dt>Залишок</dt><dd>{formatExactPrice(order.remainingAmount, order.currency)}</dd></div>
            </>
          ) : null}
          {paid ? (
            <>
              <div><dt>Дата оплати</dt><dd>{order.paidAt ? formatDateTime(order.paidAt) : "—"}</dd></div>
              <div><dt>Спосіб оплати</dt><dd>Онлайн-оплата карткою, RozetkaPay</dd></div>
              <div><dt>Продавець</dt><dd>{STORE.legalName}, РНОКПП {STORE.taxId}</dd></div>
            </>
          ) : null}
        </dl>
      </section>
      <div className={`${styles.share} ${styles.noPrint}`}>
        <span>Збережіть це посилання, щоб повернутися до статусу замовлення.</span>
        <button type="button" onClick={() => void copyLink()}>{copied ? "Скопійовано" : "Скопіювати посилання"}</button>
      </div>
      {canPay ? <button className={`btn btn--primary ${styles.noPrint}`} type="button" onClick={() => void pay()} disabled={loading}>{order.paymentStatus === "failed" ? "Спробувати оплатити ще раз" : "Перейти до оплати"}</button> : null}
      {error ? <p className={styles.error} role="alert">{error}</p> : null}
      {canPay && order.paymentStatus === "pending" ? <p className={`${styles.note} ${styles.noPrint}`}>Після оплати сторінка оновиться автоматично. Не створюйте нове замовлення.</p> : null}
      <p className={`${styles.contact} ${styles.noPrint}`}>Потрібна допомога? <Link href="/contacts"><u>Зв’яжіться з нами</u></Link>.</p>
    </div>
  );
}
