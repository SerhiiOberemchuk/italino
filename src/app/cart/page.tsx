import type { Metadata } from "next";
import { Suspense } from "react";
import { CartPage } from "@/components/cart/cart-page";
import { getEurUahRate } from "@/lib/crm/currency-rates";
import { getCapabilities } from "@/lib/crm/catalog";
import { connection } from "next/server";
import styles from "../shop.module.css";

export const metadata: Metadata = { title: "Кошик" };

async function CartWithRate() {
  await connection();
  const [capabilities, eurRate] = await Promise.all([getCapabilities(), getEurUahRate()]);
  const freeShippingFrom = capabilities.cart.currency === "UAH" ? capabilities.cart.freeShippingThreshold : null;
  return <CartPage eurRate={eurRate} freeShippingFrom={freeShippingFrom} />;
}

export default function Page() {
  return (
    <main className={`wrap ${styles.page}`}>
      <div className={styles.hero}>
        <div><p className="eyebrow">Покупки</p><h1>Кошик</h1></div>
      </div>
      <Suspense fallback={<p>Завантажуємо кошик…</p>}><CartWithRate /></Suspense>
    </main>
  );
}
