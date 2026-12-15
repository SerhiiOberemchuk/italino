"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Suspense, use, useActionState, useEffect, useRef } from "react";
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
  eurRate: number | null;
};

/** Можливості CRM приходять промісом: форма малюється одразу, залежні блоки — у своїх `<Suspense>`. */
type Props = { capabilities: Promise<CheckoutCapabilities> };
type CapabilitiesProps = { capabilities: Promise<CheckoutCapabilities> };

const INITIAL_CHECKOUT_STATE: CheckoutActionState = { status: "idle" };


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

function DeliveryCost({ capabilities, total, hydrated, items, updatedRate, updatedFreeFrom }: SummaryProps & { items: CartItem[]; updatedRate?: number | null; updatedFreeFrom?: number | null }) {
  const { eurRate, freeShippingFrom } = use(capabilities);
  const rate = updatedRate === undefined ? eurRate : updatedRate;
  const freeFrom = updatedFreeFrom === undefined ? freeShippingFrom : updatedFreeFrom;
  const delivery = italyDeliveryCharge(items, total, rate, freeFrom);
  return (
    <>
      <div className={styles.summaryRow}>
        <span>Доставка з Італії</span>
        {!hydrated ? <span><Skeleton width="7em" /></span> : <strong>{delivery === null ? "Тимчасово недоступна" : delivery === 0 ? "Безкоштовно" : formatPrice(delivery, "UAH")}</strong>}
      </div>
      {hydrated && freeFrom !== null && total < freeFrom ? <p className={styles.lineMeta}>Ще {formatPrice(amountToFreeShipping(total, freeFrom), "UAH")} у товарах — і доставка буде безкоштовною.</p> : null}
      <p className={styles.lineMeta}>{delivery === 0 ? "Доставку з Італії та Новою поштою оплачує магазин." : "1,50 €/кг, мінімум 7 €. Доставка Новою поштою за рахунок магазину."}</p>
      <input type="hidden" name="deliveryCost" value={delivery ?? ""} />
      <div className={`${styles.summaryRow} ${styles.summaryTotal}`}>
        <span>До сплати</span><strong>{!hydrated ? <Skeleton width="4.5em" /> : delivery === null ? "—" : formatPrice(total + delivery, "UAH")}</strong>
      </div>
    </>
  );
}

function MinimumNotice({ capabilities, total, hydrated }: SummaryProps) {
  const { minOrderAmount } = use(capabilities);
  if (!hydrated || minOrderAmount === null || total >= minOrderAmount) return null;
  return <p className={styles.error}>Мінімальна сума — {formatPrice(minOrderAmount, "UAH")}</p>;
}

function SubmitButton({ capabilities, total, hydrated, pending, updatedRate, updatedFreeFrom }: SummaryProps & { pending: boolean; updatedRate?: number | null; updatedFreeFrom?: number | null }) {
  const { payments, minOrderAmount, eurRate, freeShippingFrom } = use(capabilities);
  const rate = updatedRate === undefined ? eurRate : updatedRate;
  const freeFrom = updatedFreeFrom === undefined ? freeShippingFrom : updatedFreeFrom;
  const deliveryAvailable = rate !== null || (freeFrom !== null && total >= freeFrom);
  const belowMinimum = minOrderAmount !== null && total < minOrderAmount;
  return (
    <>
      {!deliveryAvailable ? <p className={styles.error}>Оформлення доставки тимчасово недоступне. Спробуйте пізніше.</p> : null}
      <button className={styles.primary} disabled={!hydrated || pending || !hasOnlinePayment(payments) || belowMinimum || !deliveryAvailable}>
        {pending ? "Створюємо…" : "Перейти до оплати"}
      </button>
    </>
  );
}

export function CheckoutForm({ capabilities }: Props) {
  const router = useRouter();
  const hydrated = useCartStore((state) => state.hydrated);
  const items = useCartStore((state) => state.items);
  const setItems = useCartStore((state) => state.setItems);
  const clearCart = useCartStore((state) => state.clear);
  const [state, formAction, pending] = useActionState(submitCheckout, INITIAL_CHECKOUT_STATE);
  const handledOrder = useRef<string | null>(null);
  const attemptInput = useRef<HTMLInputElement>(null);
  const attributionInput = useRef<HTMLInputElement>(null);

  const total = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const selected = SHIPPING_METHODS[0];

  useEffect(() => {
    if (!hydrated || !items.length) return;
    if (attemptInput.current) attemptInput.current.value = checkoutAttempt(cartFingerprint(items));
  }, [hydrated, items]);

  useEffect(() => {
    if (state.status === "cart_changed" && state.items) {
      setItems(state.items);
      return;
    }
    if (state.status !== "success" || !state.orderId || handledOrder.current === state.orderId) return;

    handledOrder.current = state.orderId;
    trackEvent("order_created", { currency: "UAH", value: state.total ?? total });
    try {
      sessionStorage.removeItem(CHECKOUT_ATTEMPT_KEY);
    } catch {
      // Замовлення вже створене; недоступне сховище не повинно блокувати перехід.
    }
    clearCart();
    if (state.paymentUrl) {
      window.location.assign(state.paymentUrl);
      return;
    }
    router.push(`/order/${encodeURIComponent(state.orderId)}`);
  }, [clearCart, router, setItems, state, total]);

  // До прочитання localStorage форма вже на місці, а рядки й суми кошика — заготовки.
  if (hydrated && !items.length) {
    return <div className={styles.empty}>Кошик порожній. Поверніться до каталогу та додайте товар.</div>;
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
        if (attemptInput.current && !attemptInput.current.value) {
          attemptInput.current.value = checkoutAttempt(cartFingerprint(items));
        }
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
      <input ref={attemptInput} type="hidden" name="attemptId" defaultValue="" />
      <input ref={attributionInput} type="hidden" name="attribution" defaultValue="" />
      <input
        type="hidden"
        name="items"
        value={JSON.stringify(items.map(({ sku, quantity, price, currency }) => ({ sku, quantity, price, currency })))}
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
      </div>

      <aside className={styles.summary}>
        <h2>Разом</h2>
        {hydrated ? items.map((item) => (
          <div className={styles.summaryRow} key={item.sku}>
            <span>{item.name} × {item.quantity}</span>
            <strong>{formatPrice(item.price * item.quantity, item.currency)}</strong>
          </div>
        )) : [0, 1].map((index) => (
          <div className={styles.summaryRow} key={index} aria-hidden="true">
            <span className={styles.summaryItemSkeleton}><Skeleton width="100%" /></span>
            <strong><Skeleton width="4em" /></strong>
          </div>
        ))}
        <Suspense fallback={(
          <div className={styles.summaryRow}>
            <span>Доставка Новою Поштою</span><span><Skeleton width="7em" /></span>
          </div>
        )}>
          <DeliveryCost capabilities={capabilities} total={total} hydrated={hydrated} items={items} updatedRate={state.deliveryRate} updatedFreeFrom={state.freeShippingFrom} />
        </Suspense>
        <div className={styles.summaryRow}>
          <span>Відправка з Мілана</span>
          <strong><NextDispatchDate fallback={SCHEDULE_COPY.dispatchOn} /></strong>
        </div>
        <p className={styles.lineMeta}>
          Отримання Новою Поштою — {SCHEDULE_COPY.transit} після відправки, зазвичай {SCHEDULE_COPY.arrivalOn}.
        </p>
        <Suspense fallback={null}>
          <MinimumNotice capabilities={capabilities} total={total} hydrated={hydrated} />
        </Suspense>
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
        <Suspense fallback={<button className={styles.primary} disabled>Перейти до оплати</button>}>
          <SubmitButton capabilities={capabilities} total={total} hydrated={hydrated} pending={pending} updatedRate={state.deliveryRate} updatedFreeFrom={state.freeShippingFrom} />
        </Suspense>
        <p className={styles.lineMeta}>Після створення замовлення відкриється захищена платіжна сторінка RozetkaPay.</p>
      </aside>
    </Form>
  );
}
