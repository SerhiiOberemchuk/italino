import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import Contacts from "@/app/contacts/page";
import Partners, { metadata } from "@/app/partners/page";
import { GET } from "@/app/sitemap-pages.xml/route";
import { SiteFooter } from "@/components/layout/site-footer";
import { getStoreCategories } from "@/lib/crm/catalog";

vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("@/lib/crm/catalog", () => ({
  getCustomerAccount: async () => ({}),
  getStoreCategories: vi.fn(),
}));

describe("Партнери Italino", () => {
  it("у футері та контактах є внутрішнє посилання без переходу на сайт CRM", () => {
    for (const element of [<SiteFooter key="footer" />, <Contacts key="contacts" />]) {
      const html = renderToStaticMarkup(element);
      expect(html.match(/href="\/partners"/g)).toHaveLength(1);
      expect(html).not.toContain("obriym-crm.com");
    }
  });

  it("називає партнерів, дає один перехід до CRM та скеровує покупця до магазину", () => {
    const html = renderToStaticMarkup(<Partners />);
    expect(metadata.alternates?.canonical).toBe("/partners");
    expect(html.match(/href="https:\/\/obriym-crm\.com\/"/g)).toHaveLength(1);
    expect(html).toContain("RozetkaPay");
    expect(html).toContain("Нова пошта");
    for (const path of ["/contacts", "/legal/payment", "/delivery", "/returns"]) {
      expect(html).toContain(`href="${path}"`);
    }
  });

  it("додає канонічну адресу один раз і не віддає неповну карту під час збою", async () => {
    vi.stubEnv("SITE_URL", "https://italino.shop");
    vi.mocked(getStoreCategories).mockResolvedValueOnce([]);
    const response = await GET();
    expect(response.status).toBe(200);
    expect((await response.text()).split("<loc>https://italino.shop/partners</loc>")).toHaveLength(2);
    vi.mocked(getStoreCategories).mockRejectedValueOnce(new Error("offline"));
    expect((await GET()).status).toBe(503);
  });
});
