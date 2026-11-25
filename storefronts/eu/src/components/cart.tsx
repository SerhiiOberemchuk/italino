"use client";

import Image from "next/image";
import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import type { Variant } from "../lib/catalog";
import type { Policy } from "../lib/checkout-settings";
import { copy, money, type Locale } from "../lib/messages";
import { updateBag, useBag } from "./bag";

type CheckoutDetails = { shippingCents: number; delivery: string; policies: Policy; seller: string };

export function Cart({ locale, variants, checkout }: { locale: Locale; variants: Variant[]; checkout?: CheckoutDetails }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const attempt = useRef<{ body: string; id: string } | null>(null);
  const items = useBag().map((line) => ({ ...line, variant: variants.find(({ sku }) => sku === line.sku) }));
  const t = copy[locale];
  const subtotal = items.reduce((total, { quantity, variant }) => total + quantity * (variant?.cents ?? 0), 0);
  const changed = items.some(({ quantity, variant }) => !variant || quantity > variant.available);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !checkout || changed) return;
    const form = new FormData(event.currentTarget);
    const payload = {
      locale, shippingCents: checkout.shippingCents,
      items: items.map(({ sku, quantity, variant }) => ({ sku, quantity, cents: variant?.cents })),
      customer: Object.fromEntries(form.entries()),
    };
    const body = JSON.stringify(payload);
    if (attempt.current?.body !== body) attempt.current = { body, id: `italino-eu-${crypto.randomUUID()}` };
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/checkout", { method: "POST",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...payload, id: attempt.current.id }) });
      if (!response.ok) { setError(response.status === 409 ? t.changed : t.error); return; }
      const { order, payment }: { order: string; payment?: string } = await response.json();
      // Зберігаємо адресу замовлення в історії, щоб можна було відновити оплату.
      window.history.replaceState(null, "", order);
      window.location.assign(payment ?? order);
    } catch { setError(t.error); }
    finally { setBusy(false); }
  }

  return <div className="summary">
    <h1>{t.cart}</h1>
    {items.length === 0 ? <p>{t.emptyCart}</p> : <>
      <ul className="lines">{items.map(({ sku, quantity, variant }) => <li className="line" key={sku}>
        {variant?.images[0] && <Image src={variant.images[0]} width={64} height={64} alt="" />}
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
