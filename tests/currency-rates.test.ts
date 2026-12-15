import { beforeEach, describe, expect, it, vi } from "vitest";
import { crmGet } from "@/lib/crm/client";
import { getEurUahRate } from "@/lib/crm/currency-rates";

vi.mock("@/lib/crm/client", () => ({ crmGet: vi.fn() }));

beforeEach(() => vi.clearAllMocks());

describe("CRM exchange rate", () => {
  it("reads EUR in workspace hryvnias from the public endpoint", async () => {
    vi.mocked(crmGet).mockResolvedValue({ data: { baseCurrency: "UAH", rates: [{ currency: "EUR", rate: 50 }] } });
    await expect(getEurUahRate()).resolves.toBe(50);
    expect(crmGet).toHaveBeenCalledWith("exchange-rates");
  });

  it("does not invent a rate when the currency, base or API is unavailable", async () => {
    vi.mocked(crmGet).mockResolvedValueOnce({ data: { baseCurrency: "EUR", rates: [{ currency: "EUR", rate: 50 }] } })
      .mockResolvedValueOnce({ data: { baseCurrency: "UAH", rates: [] } })
      .mockRejectedValueOnce(new Error("unavailable"));
    await expect(getEurUahRate()).resolves.toBeNull();
    await expect(getEurUahRate()).resolves.toBeNull();
    await expect(getEurUahRate()).resolves.toBeNull();
  });
});
