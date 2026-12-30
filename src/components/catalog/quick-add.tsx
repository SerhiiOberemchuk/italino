"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { BagIcon } from "@/components/ui/icons";
import { trackEvent } from "@/lib/analytics";
import { useCartStore } from "@/lib/cart";
import type { ProductCard } from "@/lib/catalog/product-cards";
import type { StoreVariant } from "@/lib/catalog/store-variant";
import { isPurchasable, sellableQuantity } from "@/lib/catalog/variants";
import styles from "./quick-add.module.css";

const QuickAddDialog = dynamic(() => import("./quick-add-dialog"), {
  loading: () => <span role="status">Завантажуємо варіанти…</span>,
});

type Intent = { product: ProductCard; onAdded: () => void };
const OpenDialog = createContext<((intent: Intent) => void) | null>(null);
const loadingById = new Map<string, Promise<StoreVariant[]>>();

function requestVariants(id: string) {
  const existing = loadingById.get(id);
  if (existing) return existing;
  const pending = fetch(`/api/catalog/variants?key=${encodeURIComponent(id)}`)
    .then(async (response) => {
      if (!response.ok) throw new Error("Unavailable");
      const data = await response.json() as { variants: StoreVariant[] };
      if (!Array.isArray(data.variants)) throw new Error("Invalid variants");
      return data.variants;
    })
    .finally(() => loadingById.delete(id));
  loadingById.set(id, pending);
  return pending;
}

/** Один діалог на сітку. Після закриття не тримаємо масиви переглянутих моделей. */
export function QuickAddProvider({ children }: { children: ReactNode }) {
  const [active, setActive] = useState<(Intent & { variants: StoreVariant[] | null }) | null>(null);
  const requestId = useRef(0);
  useEffect(() => () => { requestId.current++; }, []);

  function close() {
    requestId.current++;
    setActive(null);
  }

  function add({ product, onAdded }: Intent, variant: StoreVariant) {
    if (!isPurchasable(variant) || !variant.sku || variant.price === null) return;
    useCartStore.getState().addItem({
      productId: variant.id, sku: variant.sku, name: variant.name,
      image: variant.images[0]?.url ?? product.image, price: variant.price, currency: variant.currency,
      color: variant.color, size: variant.size, quantity: 1,
      href: `/product/${encodeURIComponent(product.id)}?sku=${encodeURIComponent(variant.sku)}`,
      maxQuantity: sellableQuantity(variant), weight: variant.weight ?? null,
    });
    trackEvent("add_to_cart", { currency: variant.currency, value: variant.price,
      items: [{ item_id: variant.id, item_name: variant.name, price: variant.price, quantity: 1 }] });
    onAdded();
  }

  async function begin(intent: Intent) {
    const current = ++requestId.current;
    setActive({ ...intent, variants: null });
    const variants = await requestVariants(intent.product.id).catch(() => []);
    if (current !== requestId.current) return;
    if (variants.length === 1 && isPurchasable(variants[0])) {
      add(intent, variants[0]);
      close();
    } else {
      setActive({ ...intent, variants });
    }
  }

  return (
    <OpenDialog.Provider value={begin}>
      {children}
      {active ? <QuickAddDialog key={active.product.id} product={active.product} variants={active.variants}
        close={close} add={(row) => add(active, row)} retry={() => begin(active)} /> : null}
    </OpenDialog.Provider>
  );
}

export function QuickAdd({ product }: { product: ProductCard }) {
  const open = useContext(OpenDialog);
  const [added, setAdded] = useState(false);
  if (!open) throw new Error("QuickAdd requires QuickAddProvider");
  return (
    <div className={styles.cardAction}>
      <div className={styles.added} role="status">{added ? <>Додано · <Link href="/cart">Кошик</Link></> : null}</div>
      <button type="button" className={styles.quickButton} aria-label={`Додати в кошик: ${product.name}`}
        onClick={() => { setAdded(false); open({ product, onAdded: () => setAdded(true) }); }}>
        <BagIcon /><span>У кошик</span>
      </button>
    </div>
  );
}
