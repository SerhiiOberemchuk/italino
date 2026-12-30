import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { crmGet } from "./client";

/** CRM rates are units of the workspace currency per one unit of foreign currency. */
export async function getEurUahRate(): Promise<number | null> {
  try {
    const response = await crmGet<{ data?: { baseCurrency?: string; rates?: { currency: string; rate: number }[] } }>("exchange-rates");
    if (response.data?.baseCurrency !== "UAH" || !Array.isArray(response.data.rates)) return null;
    const value = response.data.rates.find((item) => item.currency === "EUR")?.rate;
    return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

/** Короткий кеш лише для інтерфейсу. Оформлення звіряє курс заново. */
export async function getDisplayEurUahRate(): Promise<number | null> {
  "use cache: remote";
  cacheTag("exchange-rates");
  const rate = await getEurUahRate();
  if (rate === null) cacheLife("seconds");
  else cacheLife({ stale: 30, revalidate: 60, expire: 300 });
  return rate;
}
