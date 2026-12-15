"use client";

import { useRef, useState, type CSSProperties } from "react";
import { Dialog, Modal, ModalOverlay } from "react-aria-components";
import Link from "next/link";
import { BagIcon } from "@/components/ui/icons";
import { trackEvent } from "@/lib/analytics";
import { useCartStore } from "@/lib/cart";
import { swatchColor } from "@/lib/catalog/colors";
import type { ProductCard } from "@/lib/catalog/product-cards";
import { availabilityLabel, isPurchasable, pickVariant, sellableQuantity, sizesForColor, variantAxes } from "@/lib/catalog/variants";
import type { CrmProduct } from "@/lib/crm/types";
import { formatPrice } from "@/lib/format";
import styles from "./quick-add.module.css";

export function QuickAdd({ product }: { product: ProductCard }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [variants, setVariants] = useState<CrmProduct[]>([]);
  const [sku, setSku] = useState<string | null>(null);
  const [added, setAdded] = useState(false);
  const requestId = useRef(0);
  const addItem = useCartStore((state) => state.addItem);

  function add(variant: CrmProduct) {
    if (!isPurchasable(variant) || !variant.sku || variant.price === null) return;
    addItem({ productId: variant.id, sku: variant.sku, name: variant.name,
      image: variant.images[0]?.url ?? product.image, price: variant.price, currency: variant.currency,
      color: variant.color, size: variant.size, quantity: 1,
      href: `/product/${encodeURIComponent(product.id)}?sku=${encodeURIComponent(variant.sku)}`,
      maxQuantity: sellableQuantity(variant), weight: variant.weight ?? null });
    trackEvent("add_to_cart", { currency: variant.currency, value: variant.price,
      items: [{ item_id: variant.id, item_name: variant.name, price: variant.price, quantity: 1 }] });
    setAdded(true);
  }

  async function begin() {
    const request = ++requestId.current;
    setAdded(false);
    setError(false);
    setLoading(true);
    setOpen(true);
    try {
      const response = await fetch(`/api/catalog/variants?key=${encodeURIComponent(product.id)}`);
      if (!response.ok) throw new Error("Unavailable");
      const result = await response.json() as { variants: CrmProduct[] };
      if (request !== requestId.current) return;
      if (!Array.isArray(result.variants) || !result.variants.length) throw new Error("No variants");
      const preferredSku = new URL(product.href, window.location.origin).searchParams.get("sku");
      const chosen = pickVariant(result.variants, { sku: preferredSku });
      setVariants(result.variants);
      setSku(chosen.sku);
      if (result.variants.length === 1 && isPurchasable(chosen)) {
        add(chosen);
        setOpen(false);
      }
    } catch {
      if (request === requestId.current) setError(true);
    } finally {
      if (request === requestId.current) setLoading(false);
    }
  }

  function changeOpen(next: boolean) {
    if (!next) requestId.current += 1;
    setOpen(next);
  }

  const selected = variants.length ? pickVariant(variants, { sku }) : null;
  const axes = variantAxes(variants);

  return (
    <>
      <div className={styles.cardAction}>
        <div className={styles.added} role="status">{added && !open ? <>Додано · <Link href="/cart">Кошик</Link></> : null}</div>
        <button type="button" className={styles.quickButton} onClick={begin} aria-label={`Додати в кошик: ${product.name}`}>
          <BagIcon /><span>У кошик</span>
        </button>
      </div>
      <ModalOverlay isOpen={open} onOpenChange={changeOpen} isDismissable className={styles.overlay}>
        <Modal className={styles.modal}>
          <Dialog aria-label={`Вибір товару: ${product.name}`} className={styles.dialog}>
            <div className={styles.header}>
              <div><p className={styles.eyebrow}>Швидке замовлення</p><h2>{product.name}</h2></div>
              <button type="button" className={styles.close} aria-label="Закрити" onClick={() => changeOpen(false)}>×</button>
            </div>
            {loading ? <p role="status">Завантажуємо варіанти…</p> : error || !selected ? (
              <div role="alert"><p>Не вдалося завантажити варіанти товару.</p><button className={styles.retry} onClick={begin}>Спробувати ще раз</button></div>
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
                <button type="button" className={styles.addButton} disabled={!isPurchasable(selected)} onClick={() => { add(selected); setOpen(false); }}>
                  {isPurchasable(selected) ? "Додати в кошик" : "Недоступно для замовлення"}
                </button>
              </div>
            )}
          </Dialog>
        </Modal>
      </ModalOverlay>
    </>
  );
}
