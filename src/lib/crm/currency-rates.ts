import "server-only";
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
