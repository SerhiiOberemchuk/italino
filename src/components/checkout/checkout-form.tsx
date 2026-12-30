"use client";

import Link from "next/link";
import { Suspense, use, useActionState, useRef, useSyncExternalStore, type ReactNode } from "react";
import { Checkbox } from "@heroui/react/checkbox";
import { FieldError } from "@heroui/react/field-error";
import { Form } from "@heroui/react/form";
import { Label } from "@heroui/react/label";
import { ContactField } from "./contact-field";
import { submitCheckout, type CheckoutActionState } from "@/app/checkout/actions";
import { NovaPoshtaFields } from "@/components/checkout/nova-poshta-fields";
import { NextDispatchDate } from "@/components/home/dispatch-clock";
import { CardMarks } from "@/components/ui/payment-marks";
import { Skeleton } from "@/components/ui/skeleton";
import { useCartStore } from "@/lib/cart";
import { lineKopecks, merchandiseTotal, reconcileLines, remainingLines } from "@/components/cart/reconcile";
import { useDeliveryRate } from "@/components/cart/use-delivery-rate";
import { formatExactPrice as formatPrice } from "@/lib/format";
import type { CrmCapabilityMethod } from "@/lib/crm/types";
import { SHIPPING_METHODS } from "@/lib/shipping/methods";
import { SCHEDULE_COPY } from "@/lib/shipping/schedule";
import { ROZETKAPAY_PAYMENT_KEY } from "@/lib/store";
import { italyDeliveryCharge } from "@/lib/shipping/italy";
import { amountToFreeShipping } from "@/lib/shipping/free-shipping";
import type { CartItem } from "@/lib/cart-item";
import { trackEvent } from "@/lib/analytics";
import { serializeStoredAttribution } from "@/lib/attribution";
import { cartFingerprint, checkoutAttempt, CHECKOUT_ATTEMPT_KEY } from "@/lib/checkout/attempt";
import styles from "@/app/shop.module.css";

export type CheckoutCapabilities = {
  payments: CrmCapabilityMethod[];
  minOrderAmount: number | null;
  /** Поріг безкоштовної доставки з CRM; `null` — не задано. */
  freeShippingFrom: number | null;
};

/** Можливості CRM приходять промісом: форма малюється одразу, залежні блоки — у своїх `<Suspense>`. */
type Props = { capabilities: Promise<CheckoutCapabilities> };
type CapabilitiesProps = { capabilities: Promise<CheckoutCapabilities> };

const INITIAL_CHECKOUT_STATE: CheckoutActionState = { status: "idle" };
const LAST_ORDER_KEY = "italino-last-checkout-order";

function getLastOrder() {
  try { return sessionStorage.getItem(LAST_ORDER_KEY); } catch { return null; }
}

function subscribeToReturn(refresh: () => void) {
  window.addEventListener("pageshow", refresh);
  return () => window.removeEventListener("pageshow", refresh);
}

function openReceipt(orderId: string) {
  // Повний перехід завершує сесію Clarity публічної сторінки до відкриття приватної адреси.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  window.location.assign(`/order/${encodeURIComponent(orderId)}`);
}

function OrderLink({ orderId }: { orderId: string }) {
  // Ключ перегляду не записуємо у DOM сторінки з аналітикою.
  return (
    <button className={styles.primary} type="button" onClick={() => openReceipt(orderId)}>
      Переглянути замовлення
    </button>
  );
}

async function submitCart(data: FormData): Promise<CheckoutActionState> {
  const snapshot = useCartStore.getState().items;
  if (cartFingerprint(snapshot) !== data.get("items")) {
    return { status: "error", message: "Кошик змінився. Перевірте склад замовлення." };
  }
  // Застосовуємо кожну відповідь тут один раз. Відновлення Activity не повторює дію.
  const result = await submitCheckout(INITIAL_CHECKOUT_STATE, data);
  const current = useCartStore.getState();
  if (result.status === "cart_changed" && result.items) {
    current.setItems(reconcileLines(snapshot, current.items, result.items).items);
  }
  if (result.status === "success" && result.orderId) {
    try {
      sessionStorage.setItem(LAST_ORDER_KEY, result.orderId);
      const attempt = JSON.parse(sessionStorage.getItem(CHECKOUT_ATTEMPT_KEY) ?? "null");
      if (attempt?.id === data.get("attemptId")) sessionStorage.removeItem(CHECKOUT_ATTEMPT_KEY);
    } catch {
      // Приватний режим не повинен блокувати перехід до оплати.
    }
    current.setItems(remainingLines(snapshot, current.items));
    try {
      trackEvent("order_created", { currency: "UAH", value: result.total ?? merchandiseTotal(snapshot) });
    } catch {
      // Збій аналітики не повинен завадити оплаті.
    }
    if (result.paymentUrl) window.location.assign(result.paymentUrl);
    else openReceipt(result.orderId);
  }
  return result;
}

function hasOnlinePayment(payments: CrmCapabilityMethod[]): boolean {
  return payments.some((method) => method.key === ROZETKAPAY_PAYMENT_KEY);
}

function PaymentOptions({ capabilities }: CapabilitiesProps) {
  if (!hasOnlinePayment(use(capabilities).payments)) {
    return <p className={styles.error}>Онлайн-оплата тимчасово недоступна. Спробуйте пізніше.</p>;
  }
  return (
    <>
      <label className={styles.radio}>
        <input type="radio" name="payment" value={ROZETKAPAY_PAYMENT_KEY} defaultChecked required />
        <span>
          <strong>Онлайн-оплата карткою</strong><br />
          <small>Visa, Mastercard, ПРОСТІР; Apple Pay і Google Pay — якщо доступні на платіжній сторінці RozetkaPay</small>
        </span>
      </label>
      <CardMarks />
    </>
  );
}

function PaymentOptionsSkeleton() {
  return (
    <div className={styles.radio} aria-hidden="true">
      <span className={styles.radioSkeleton}>
        <Skeleton width="11em" />
        <br />
        <small><Skeleton width="92%" /></small>
      </span>
    </div>
  );
}

type SummaryProps = CapabilitiesProps & { total: number; hydrated: boolean };

function CheckoutQuote({ capabilities, total, hydrated, items, updatedRate, updatedFreeFrom, pending, children }: SummaryProps & {
  items: CartItem[];
  updatedRate?: number | null;
  updatedFreeFrom?: number | null;
  pending: boolean;
  children: ReactNode;
}) {
  const { freeShippingFrom, payments, minOrderAmount } = use(capabilities);
  const freeFrom = updatedFreeFrom === undefined ? freeShippingFrom : updatedFreeFrom;
  const estimate = useDeliveryRate(hydrated && items.length > 0 && updatedRate == null && (freeFrom === null || total < freeFrom));
  const rate = updatedRate ?? estimate;
  const waiting = !hydrated || rate === undefined;
  const delivery = italyDeliveryCharge(items, total, rate ?? null, freeFrom);
  const belowMinimum = minOrderAmount !== null && total < minOrderAmount;
  return (
    <>
      <div className={styles.summaryRow}>
        <span>Доставка з Італії</span>
        {waiting ? <span><Skeleton width="7em" /></span> : <strong>{delivery === null ? "Тимчасово недоступна" : delivery === 0 ? "Безкоштовно" : formatPrice(delivery, "UAH")}</strong>}
      </div>
      {hydrated && freeFrom !== null && total < freeFrom ? <p className={styles.lineMeta}>Ще {formatPrice(amountToFreeShipping(total, freeFrom), "UAH")} у товарах — і доставка буде безкоштовною.</p> : null}
      <p className={styles.lineMeta}>{delivery === 0 ? "Доставку з Італії та Новою поштою оплачує магазин." : "1,50 €/кг, мінімум 7 €. Доставка Новою поштою за рахунок магазину."}</p>
      <input type="hidden" name="deliveryCost" value={delivery ?? ""} />
      <div className={`${styles.summaryRow} ${styles.summaryTotal}`}>
        <span>До сплати</span><strong>{waiting ? <Skeleton width="4.5em" /> : delivery === null ? "—" : formatPrice(total + delivery, "UAH")}</strong>
      </div>
      {hydrated && belowMinimum ? <p className={styles.error}>Мінімальна сума — {formatPrice(minOrderAmount, "UAH")}</p> : null}
      {children}
      {!waiting && delivery === null ? <p className={styles.error}>Оформлення доставки тимчасово недоступне. Спробуйте пізніше.</p> : null}
      <button className={styles.primary} disabled={waiting || pending || !hasOnlinePayment(payments) || belowMinimum || delivery === null}>
        {pending ? "Створюємо…" : "Перейти до оплати"}
      </button>
    </>
  );
}

export function CheckoutForm({ capabilities }: Props) {
  const hydrated = useCartStore((state) => state.hydrated);
  const items = useCartStore((state) => state.items);
  const attempt = useRef<{ fingerprint: string; id: string } | null>(null);
  const [state, formAction, pending] = useActionState(async (previous: CheckoutActionState, data: FormData) => {
    const fingerprint = String(data.get("items"));
    if (attempt.current?.fingerprint !== fingerprint || previous.status === "success") {
      attempt.current = { fingerprint, id: checkoutAttempt(fingerprint) };
    }
    data.set("attemptId", attempt.current.id);
    return submitCart(data);
  }, INITIAL_CHECKOUT_STATE);
  const lastOrder = useSyncExternalStore(subscribeToReturn, getLastOrder, () => null);
  const attributionInput = useRef<HTMLInputElement>(null);

  const total = merchandiseTotal(items);
  const selected = SHIPPING_METHODS[0];

  // До прочитання localStorage форма вже на місці, а рядки й суми кошика — заготовки.
  if (hydrated && !items.length) {
    const orderId = state.orderId ?? lastOrder;
    return <div className={styles.empty}>{orderId ? <OrderLink orderId={orderId} /> : "Кошик порожній. Поверніться до каталогу та додайте товар."}</div>;
  }

  return (
    // Ім’я, телефон, e-mail і відділення не мають потрапляти в записи Clarity.
    <Form
      className={styles.checkoutLayout}
      action={formAction}
      validationErrors={state.fieldErrors}
      // React resets uncontrolled fields after any resolved action, including an error response.
      // Successful checkout already clears the cart and navigates away; keep drafts on retries.
      render={(props) => <form {...props} onResetCapture={(event) => event.preventDefault()} />}
      onSubmit={() => {
        // Читаємо в момент відправки: візит міг бути записаний уже після першого рендера.
        if (attributionInput.current) {
          try {
            attributionInput.current.value = serializeStoredAttribution(window.localStorage);
          } catch {
            attributionInput.current.value = "";
          }
        }
        trackEvent("checkout_submit");
      }}
      data-clarity-mask="True"
    >
      <input ref={attributionInput} type="hidden" name="attribution" defaultValue="" />
      <input
        type="hidden"
        name="items"
        value={cartFingerprint(items)}
      />
      <div className={styles.form}>
        <section className={styles.section}>
          <h2>1. Контакти</h2>
          <div className={styles.fields}>
            <ContactField label="Ім’я" name="firstName" maxLength={120} autoComplete="given-name" />
            <ContactField label="Прізвище" name="lastName" maxLength={120} autoComplete="family-name" />
            <ContactField label="Телефон" name="phone" type="tel" maxLength={50} autoComplete="tel" placeholder="+380…" />
            <ContactField label="E-mail" name="email" type="email" maxLength={255} autoComplete="email" />
          </div>
        </section>

        <section className={styles.section}>
          <h2>2. Доставка</h2>
          <div className={styles.fields}>
            {SHIPPING_METHODS.length > 1 ? (
              SHIPPING_METHODS.map((method, index) => (
                <label className={styles.radio} key={method.key}>
                  <input type="radio" name="shipping" value={method.key} defaultChecked={index === 0} required />
                  <span><strong>{method.label}</strong><br /><small>{method.hint}</small></span>
                </label>
              ))
            ) : (
              /* Єдиний перевізник — радіокнопка без вибору лише плутала б. */
              <div className={styles.radio}>
                <input type="hidden" name="shipping" value={selected.key} />
                <span><strong>{selected.label}</strong><br /><small>{selected.hint}</small></span>
              </div>
            )}
          </div>
          <NovaPoshtaFields />
          <label className={styles.field}>Коментар
            <textarea className={styles.textarea} name="comment" maxLength={1000} />
          </label>
        </section>

        <section className={styles.section}>
          <h2>3. Оплата</h2>
          <Suspense fallback={<PaymentOptionsSkeleton />}>
            <PaymentOptions capabilities={capabilities} />
          </Suspense>
        </section>

        {state.message ? <p className={styles.error} role="alert">{state.message}</p> : null}
        {state.orderId ? <OrderLink orderId={state.orderId} /> : null}
      </div>

      <aside className={styles.summary}>
        <h2>Разом</h2>
        {hydrated ? items.map((item) => (
          <div className={styles.summaryRow} key={item.sku}>
            <span>{item.name} × {item.quantity}</span>
            <strong>{formatPrice(lineKopecks(item) / 100, item.currency)}</strong>
          </div>
        )) : [0, 1].map((index) => (
          <div className={styles.summaryRow} key={index} aria-hidden="true">
            <span className={styles.summaryItemSkeleton}><Skeleton width="100%" /></span>
            <strong><Skeleton width="4em" /></strong>
          </div>
        ))}
        <Suspense fallback={(
          <div className={styles.summaryRow}>
            <span>Доставка з Італії</span><span><Skeleton width="7em" /></span>
          </div>
        )}>
          <CheckoutQuote capabilities={capabilities} total={total} hydrated={hydrated} items={items} pending={pending} updatedRate={state.deliveryRate} updatedFreeFrom={state.freeShippingFrom}>
            <div className={styles.summaryRow}>
              <span>Відправка з Мілана</span>
              <strong><NextDispatchDate fallback={SCHEDULE_COPY.dispatchOn} /></strong>
            </div>
            <p className={styles.lineMeta}>
              Отримання Новою Поштою — {SCHEDULE_COPY.transit} після відправки, зазвичай {SCHEDULE_COPY.arrivalOn}.
            </p>
            <p className={styles.terms}>
              Повна сума списується з картки одразу під час оплати. Оплачене замовлення можна скасувати до відправки
              з Мілана, а товар — повернути протягом 14 днів після отримання.{" "}
              <Link href="/legal/payment" target="_blank">Умови оплати</Link> ·{" "}
              <Link href="/returns" target="_blank">Обмін і повернення</Link>
            </p>
            <Checkbox className={styles.consentField} name="consent" value="accepted" isRequired>
              <Checkbox.Content className={styles.consent}>
                <Checkbox.Control className={styles.consentControl}><Checkbox.Indicator /></Checkbox.Control>
                <Label>
                  Погоджуюся з <Link href="/legal/offer" target="_blank">публічною офертою</Link> та{" "}
                  <Link href="/legal/privacy" target="_blank">політикою конфіденційності</Link>.
                </Label>
              </Checkbox.Content>
              <FieldError className={styles.fieldError} />
            </Checkbox>
          </CheckoutQuote>
        </Suspense>
        <p className={styles.lineMeta}>Після створення замовлення відкриється захищена платіжна сторінка RozetkaPay.</p>
      </aside>
    </Form>
  );
}
