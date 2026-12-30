import { connection } from "next/server";
import { getDisplayEurUahRate } from "@/lib/crm/currency-rates";

/** Лише для попередньої оцінки. Перед оплатою сервер перевіряє актуальний курс. */
export async function GET() {
  await connection();
  const eurRate = await getDisplayEurUahRate();
  return Response.json({ eurRate }, { status: eurRate === null ? 503 : 200 });
}
