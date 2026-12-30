"use client";

import { useState, type CSSProperties } from "react";
import { Dialog, Modal, ModalOverlay } from "react-aria-components";
import { swatchColor } from "@/lib/catalog/colors";
import type { ProductCard } from "@/lib/catalog/product-cards";
import type { StoreVariant } from "@/lib/catalog/store-variant";
import { availabilityLabel, isPurchasable, pickVariant, sizesForColor, variantAxes } from "@/lib/catalog/variants";
import { formatPrice } from "@/lib/format";
import styles from "./quick-add.module.css";

type Props = {
  product: ProductCard;
  variants: StoreVariant[] | null;
  close: () => void;
  retry: () => void;
  add: (variant: StoreVariant) => void;
};

export default function QuickAddDialog({ product, variants: rows, add, close, retry }: Props) {
  const [sku, setSku] = useState<string | null>(null);
  const preferred = new URL(product.href, "https://store.invalid").searchParams.get("sku");
  const loading = rows === null;
  const variants = rows ?? [];
  const selected = variants.length ? pickVariant(variants, { sku: sku ?? preferred }) : null;
  const axes = variantAxes(variants);
  return (
    <ModalOverlay isOpen onOpenChange={(next) => { if (!next) close(); }} isDismissable className={styles.overlay}>
      <Modal className={styles.modal}>
        <Dialog aria-label={`Вибір товару: ${product.name}`} className={styles.dialog}>
          <div className={styles.header}>
            <div><p className={styles.eyebrow}>Швидке замовлення</p><h2>{product.name}</h2></div>
            <button type="button" className={styles.close} aria-label="Закрити" onClick={() => close()}>×</button>
          </div>
          {loading ? <p role="status">Завантажуємо варіанти…</p> : !selected ? (
            <div role="alert"><p>Не вдалося завантажити варіанти товару.</p><button className={styles.retry} onClick={retry}>Спробувати ще раз</button></div>
          ) : (
            <div className={styles.content}>
              <p className={styles.price}>{selected.price === null ? "Ціна за запитом" : formatPrice(selected.price, selected.currency)}</p>
              <p className={styles.availability}>{availabilityLabel(selected)}</p>
              {axes.colors.length > 1 ? <fieldset className={styles.group}><legend>Колір: {selected.color}</legend><div className={styles.swatches}>
                {axes.colors.map((color) => <button key={color.name} type="button" className={styles.swatch}
                  style={{ "--swatch-color": swatchColor(color.name) } as CSSProperties}
                  aria-label={color.name} title={color.name} aria-pressed={selected.color === color.name}
                  onClick={() => setSku(pickVariant(variants, { color: color.name, size: selected.size }).sku)} />)}
              </div></fieldset> : null}
              {axes.hasSizes ? <fieldset className={styles.group}><legend>Розмір</legend><div className={styles.sizes}>
                {sizesForColor(variants, axes.colors.length ? selected.color : null).map((size) => <button type="button" key={size.size}
                  aria-pressed={selected.size === size.size} disabled={!size.available} onClick={() => setSku(size.sku)}>{size.size}</button>)}
              </div></fieldset> : null}
              {axes.colors.length === 0 && !axes.hasSizes && variants.length > 1 ? <fieldset className={styles.group}><legend>Варіант</legend><div className={styles.sizes}>
                {variants.map((variant) => <button type="button" key={variant.id} aria-pressed={variant.sku === selected.sku}
                  disabled={!isPurchasable(variant)} onClick={() => setSku(variant.sku)}>{variant.sku ?? variant.name}</button>)}
              </div></fieldset> : null}
              <p className={styles.sku}>Артикул: {selected.sku ?? "—"}</p>
              <button type="button" className={styles.addButton} disabled={!isPurchasable(selected)} onClick={() => { add(selected); close(); }}>
                {isPurchasable(selected) ? "Додати в кошик" : "Недоступно для замовлення"}
              </button>
            </div>
          )}
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}
