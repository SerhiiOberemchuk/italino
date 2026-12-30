import { beforeEach, describe, expect, it, vi } from "vitest";
import { cacheTag } from "next/cache";
import { GET as cities } from "@/app/api/shipping/cities/route";
import { GET as warehouses } from "@/app/api/shipping/warehouses/route";
import { crmGet, CrmError } from "@/lib/crm/client";

vi.mock("next/cache", () => ({ cacheTag: vi.fn(), cacheLife: vi.fn() }));
vi.mock("@/lib/crm/client", async (original) => ({
  ...await original<typeof import("@/lib/crm/client")>(), crmGet: vi.fn(),
}));

const cityRequest = () => cities(new Request("https://store.test/api/shipping/cities?q=Kyiv"));
const warehouseRequest = () => warehouses(new Request("https://store.test/api/shipping/warehouses?cityRef=kyiv"));

describe("Nova Poshta directory validation", () => {
  beforeEach(() => vi.clearAllMocks());

  it("allows valid empty arrays and applies both invalidation tags", async () => {
    vi.mocked(crmGet).mockResolvedValue({ data: [], pagination: { total: 0 } });
    expect(await (await cityRequest()).json()).toEqual({ cities: [] });
    expect(await (await warehouseRequest()).json()).toEqual({ warehouses: [], total: 0 });
    expect(cacheTag).toHaveBeenCalledWith("shipping", "np-cities");
    expect(cacheTag).toHaveBeenCalledWith("shipping", "np-warehouses");
  });

  it.each([{ data: null }, { data: {} }, { data: [null] }, { data: [{ label: "Kyiv", ref: "" }] }])(
    "rejects a broken directory without returning a successful empty search %j", async (bad) => {
      vi.mocked(crmGet).mockResolvedValue(bad);
      expect((await cityRequest()).status).toBe(502);
      expect((await warehouseRequest()).status).toBe(502);
    },
  );

  it("rejects an inconsistent total but preserves a real larger total", async () => {
    const data = [{ label: "Відділення", ref: "ref", number: "1", other: true }];
    vi.mocked(crmGet).mockResolvedValueOnce({ data, pagination: { total: 0 } })
      .mockResolvedValueOnce({ data, pagination: { total: 12 } });
    expect((await warehouseRequest()).status).toBe(502);
    expect(await (await warehouseRequest()).json()).toEqual({
      warehouses: [{ label: "Відділення", ref: "ref", number: "1" }], total: 12,
    });
  });

  it("keeps throttling and upstream failures distinct", async () => {
    vi.mocked(crmGet).mockRejectedValueOnce(new CrmError("LIMIT", 429))
      .mockRejectedValueOnce(new CrmError("BAD_GATEWAY", 502));
    expect((await cityRequest()).status).toBe(429);
    expect((await warehouseRequest()).status).toBe(503);
  });
});
