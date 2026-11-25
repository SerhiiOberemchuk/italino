"use client";

import Image from "next/image";
import { useState } from "react";
import type { Variant } from "../lib/catalog";
import { copy, money, type Locale } from "../lib/messages";
import { addToBag } from "./bag";
import { Photo } from "./photo";

export function Product({ locale, variants }: { locale: Locale; variants: Variant[] }) {
  const [sku, setSku] = useState((variants.find(({ available }) => available) ?? variants[0]).sku);
  const [photo, setPhoto] = useState(0);
  const [added, setAdded] = useState(false);
  const variant = variants.find((entry) => entry.sku === sku) ?? variants[0];
  const t = copy[locale];
  return <article className="product">
    <div>
      <Photo src={variant.images[photo]} alt={variant.name} sizes="(max-width: 768px) 96vw, 52vw" priority />
      {variant.images.length > 1 && <div className="thumbnails">{variant.images.map((src, index) =>
        <button type="button" key={src} aria-label={`${variant.name} ${index + 1}`} aria-pressed={index === photo} onClick={() => setPhoto(index)}>
          <Image src={src} alt="" width={60} height={60} />
        </button>)}</div>}
    </div>
    <div className="product-info">
      <h1>{variant.name}</h1><p className="price">{money(variant.cents, locale)}</p>
      {variant.description && <p>{variant.description}</p>}
      {variants.length > 1 && <label>{t.variants}<select value={variant.sku} onChange={({ target }) => {
        setSku(target.value); setPhoto(0); setAdded(false);
      }}>
        {variants.map((item) => <option key={item.sku} value={item.sku}>{item.color ? `${item.color} · ` : ""}{item.sku}{item.available ? "" : ` · ${t.soldOut}`}</option>)}
      </select></label>}
      <button className="button" type="button" disabled={!variant.available} onClick={() => {
        setAdded(addToBag(variant));
      }}>{variant.available ? t.add : t.soldOut}</button>
      <p role="status">{added ? t.added : ""}</p>
    </div>
  </article>;
}
