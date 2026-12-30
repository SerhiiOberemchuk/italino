"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { beginAttempt, pendingAttempt, type CartQuote, type RecoveredOrder } from "../lib/cart";
import { copy, money, type Locale } from "../lib/messages";
import { confirmOrder, updateBag, useBag } from "./bag";

async function loadCart(locale: Locale, skus: string[], signal?: AbortSignal) {
  const pendingId = pendingAttempt()?.id;
  if (!skus.length && !pendingId) return { variants: [] } as CartQuote;
  const response = await fetch("/api/cart", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ locale, skus, pendingId }), signal,
  });
  if (!response.ok) throw new Error("Cart unavailable");
  const result = await response.json() as CartQuote | RecoveredOrder;
  if (signal?.aborted) return;
  if ("order" in result) {
    if (pendingId) confirmOrder(pendingId, result.cancelled);
    window.location.assign(result.order);
    return;
  }
  return result;
}

export function Cart({ locale }: { locale: Locale }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const bag = useBag();
  const [version, setVersion] = useState(0);
  const key = JSON.stringify([locale, version, bag.map(({ sku }) => sku).sort()]);
  const [result, setResult] = useState<{ key: string; data?: CartQuote }>();
  useEffect(() => {
    const controller = new AbortController();
    const [, , skus] = JSON.parse(key) as [Locale, number, string[]];
    loadCart(locale, skus, controller.signal).then((data) => {
      if (data && !controller.signal.aborted) setResult({ key, data });
    }).catch(() => {
      if (!controller.signal.aborted) setResult({ key });
    });
    return () => controller.abort();
  }, [key, locale]);
  const quote = result?.key === key ? result.data : undefined;
  const checkout = quote?.checkout;
  const items = bag.map((line) => ({ ...line, variant: quote?.variants.find(({ sku }) => sku === line.sku) }));
  const t = copy[locale];
  const subtotal = items.reduce((total, { quantity, variant }) => total + quantity * (variant?.cents ?? 0), 0);
  const changed = items.some(({ quantity, variant }) => !variant || quantity > variant.available);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || !checkout || changed || !items.length) return;
    const form = new FormData(event.currentTarget);
    const payload = {
      locale, shippingCents: checkout.shippingCents,
      items: items.map(({ sku, quantity, variant }) => ({ sku, quantity, cents: variant?.cents })),
      customer: Object.fromEntries(form.entries()),
    };
    submitting.current = true;
    setBusy(true); setError("");
    try {
      const previous = pendingAttempt();
      if (previous && JSON.stringify(previous.lines) !== JSON.stringify(bag)) {
        // Resolve an ambiguous response against its original bag snapshot
        // before replacing it with a changed set of lines.
        if (!await loadCart(locale, [])) return;
      }
      const attempt = beginAttempt(bag);
      const response = await fetch("/api/checkout", { method: "POST",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...payload, ...attempt }) });
      if (!response.ok) { setError(response.status === 409 ? t.changed : t.error); return; }
      const { order, payment, cancelled } = await response.json() as RecoveredOrder & { payment?: string };
      if (order !== `/${locale}/order/${attempt.id}`) throw new Error("Unexpected order");
      confirmOrder(attempt.id, cancelled);
      // Зберігаємо адресу замовлення в історії, щоб можна було відновити оплату.
      window.history.replaceState(null, "", order);
      window.location.assign(payment ?? order);
    } catch { setError(t.error); }
    finally { submitting.current = false; setBusy(false); }
  }

  return <div className="summary">
    <h1>{t.cart}</h1>
    {result?.key !== key ? <p role="status">{t.loading}</p>
      : !quote ? <p role="alert">{t.loadError} <button type="button" className="text-button"
        onClick={() => setVersion((value) => value + 1)}>{t.retry}</button></p>
      : items.length === 0 ? <p>{t.emptyCart}</p> : <>
      <ul className="lines">{items.map(({ sku, quantity, variant }) => <li className="line" key={sku}>
        {variant?.image && <Image src={variant.image} width={64} height={64} alt="" />}
        <div className="line-title"><strong>{variant?.name ?? sku}</strong>
          <p>{variant?.color}</p>
          {variant && variant.available >= quantity
            ? <p>{money(quantity * variant.cents, locale)}</p> : <p>{t.unavailable}</p>}
        </div>
        {variant && variant.available > 0 && <label>{t.quantity}
          <select disabled={busy} value={quantity} onChange={({ target }) => updateBag(sku, Number(target.value))}>
            {quantity > variant.available && <option value={quantity} disabled>{quantity}</option>}
            {Array.from({ length: variant.available }, (_, index) => <option key={index} value={index + 1}>{index + 1}</option>)}
          </select>
        </label>}
        <button type="button" className="text-button" disabled={busy} onClick={() => updateBag(sku, 0)}>{t.remove}</button>
      </li>)}</ul>
      <div className="totals"><div><span>{t.subtotal}</span><strong>{money(subtotal, locale)}</strong></div>
        {checkout && <>
          <div><span>{t.shippingFee}</span><span>{money(checkout.shippingCents, locale)}</span></div>
          <div><span>{t.total}</span><strong>{money(subtotal + checkout.shippingCents, locale)}</strong></div>
        </>}
      </div>
      {checkout ? <>
        <h2>{t.checkout}</h2>
        <p className="notice">{t.deliveryTime} · {checkout.delivery}</p>
        <p>{checkout.seller}</p>
        <form onSubmit={submit}>
          <fieldset disabled={busy} className="form">
            <label>{t.name}<input name="firstName" autoComplete="given-name" maxLength={120} required /></label>
            <label>{t.surname}<input name="lastName" autoComplete="family-name" maxLength={120} required /></label>
            <label>{t.email}<input name="email" type="email" autoComplete="email" maxLength={254} required /></label>
            <label>{t.phone}<input name="phone" type="tel" autoComplete="tel" maxLength={40} required /></label>
            <label className="wide">{t.address}<input name="line1" autoComplete="address-line1" maxLength={255} required /></label>
            <label>{t.city}<input name="city" autoComplete="address-level2" maxLength={120} required /></label>
            <label>{t.postal}<input name="postalCode" autoComplete="postal-code" inputMode="numeric" pattern="[0-9]{5}" maxLength={5} required /></label>
            <label>{t.province}<input name="region" autoComplete="address-level1" pattern="[A-Za-z]{2}" maxLength={2} required /></label>
            <label>{t.country}<input value={t.italy} autoComplete="country-name" readOnly /></label>
            <div className="wide policies"><a href={checkout.policies.terms}>{t.terms}</a>
              <a href={checkout.policies.returns}>{t.returns}</a><a href={checkout.policies.privacy}>{t.privacy}</a>
            </div>
            <label className="wide agree"><input type="checkbox" name="accepted" value="yes" required /> {t.agree}</label>
          </fieldset>
          <button type="submit" className="button" disabled={busy || changed}>{busy ? t.sending : t.pay}</button>
          {error && <p role="alert" className="notice">{error}</p>}
        </form>
      </> : <p>{t.checkoutClosed}</p>}
    </>}
    <p className="notice"><Link href={`/${locale}#collection`}>{t.back}</Link></p>
  </div>;
}
