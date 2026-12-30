// Optional Chrome smoke test. Use a disposable context for every viewport.
// The mock image keeps the storefront's CSS geometry without reaching a CDN.
export async function measureBrowser({ chromium }, base, invalidate, reference) {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const rows = [];
  try {
    for (const width of [390, 1440]) {
      const context = await browser.newContext({
        viewport: { width, height: 844 }, isMobile: width < 500, serviceWorkers: "block",
      });
      await context.route("**/*", (route) => {
        const request = route.request();
        const url = new URL(request.url());
        if (request.resourceType() === "image" || url.pathname === "/_next/image") {
          return route.fulfill({ contentType: "image/svg+xml",
            body: '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800"><rect width="100%" height="100%" fill="silver"/></svg>' });
        }
        return url.origin === base || url.origin === reference ? route.continue() : route.abort();
      });
      const page = await context.newPage();
      page.setDefaultTimeout(9000);
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message.slice(0, 100)));
      await page.addInitScript(() => {
        const selector = location.pathname === "/catalog" ? "article h3 a" : "h1";
        const sample = () => {
          const el = document.querySelector(selector);
          if (el?.textContent.includes("ProbeItem0") && el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) {
            window.firstProduct = Math.round(performance.now());
          } else requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
      });
      const trials = reference ? 8 : 5;
      for (let trial = 0; trial < trials; trial++) {
        for (const path of ["/product/abc0", "/catalog"]) {
          const origins = reference ? (trial % 2 ? [reference, base] : [base, reference]) : [base];
          for (const origin of origins) {
            await page.goto("about:blank");
            await invalidate(["abc2"], undefined, origin);
            await page.goto(origin + path, { waitUntil: "domcontentloaded" });
            await page.waitForFunction(() => window.firstProduct > 0);
            await page.waitForFunction(() => performance.getEntriesByName("first-contentful-paint").length > 0);
            await page.waitForTimeout(trial + 1 === trials ? 300 : 80);
            const metrics = await page.evaluate(() => ({
              visible: window.firstProduct,
              fcp: Math.round(performance.getEntriesByName("first-contentful-paint")[0]?.startTime || 0),
              overflow: document.documentElement.scrollWidth - innerWidth,
            }));
            rows.push({ width, trial, path, build: origin === base ? "current" : "reference", ...metrics });
            if (trial + 1 === trials && path === "/product/abc0") {
              await page.getByRole("button", { name: /Відкрити на весь екран/ }).first().click();
              await page.locator(".yarl__portal img").first().waitFor();
              await page.waitForFunction(() => {
                const portal = document.querySelector(".yarl__portal");
                return portal && getComputedStyle(portal).position === "fixed";
              });
              await page.keyboard.press("Escape");
              await page.locator(".yarl__portal").waitFor({ state: "hidden" });
            }
          }
        }
      }
      if (width < 500) {
        await page.getByRole("button", { name: "Відкрити меню" }).click();
        await page.getByRole("dialog").first().waitFor();
        await page.keyboard.press("Escape");
        await page.getByRole("dialog").first().waitFor({ state: "hidden" });
      }
      await page.locator('article button[aria-label*="ProbeItem1"]').first().click();
      const dialog = page.getByRole("dialog", { name: /ProbeItem1/ });
      await dialog.waitFor();
      await dialog.getByRole("button", { name: "Закрити" }).click();
      await dialog.waitFor({ state: "hidden" });
      const firstCard = page.locator("article").first();
      await firstCard.locator('button[aria-label*="ProbeItem0"]').click();
      await page.waitForFunction(() => localStorage.getItem("italino-cart-v2")?.includes("TEST0"));
      if (width > 1000) {
        const input = page.locator('header input[name="q"]');
        await input.fill("ProbeItem");
        await input.press("Enter");
        await page.waitForURL("**/catalog?q=ProbeItem");
        await page.locator("article h3 a").first().waitFor();
        await page.locator('form[aria-label="Фільтри каталогу"] button[aria-haspopup="listbox"]').nth(1).click();
        await page.getByRole("option", { name: "ProbeBrand" }).click();
        await page.waitForURL((url) => url.searchParams.get("brand") === "ProbeBrand"
          && url.searchParams.get("q") === "ProbeItem");
        await page.locator("article h3 a").first().waitFor();
      }
      await page.goto(base + "/cart");
      await page.getByText("ProbeItem0", { exact: true }).first().waitFor();
      await page.goto(base + "/product/abc3");
      await page.locator(".yarl__container").first().waitFor();
      const thumb = page.getByRole("button", { name: "Фото 2 з 2" });
      await thumb.click();
      await page.locator('button[aria-label="Фото 2 з 2"][aria-current="true"]').waitFor();
      await page.locator(".yarl__slide_current button").first().click();
      await page.locator(".yarl__portal img").first().waitFor();
      await page.keyboard.press("Escape");
      if (errors.length) throw new Error(JSON.stringify(errors));
      await context.close();
    }
  } finally {
    await browser.close();
  }
  return rows;
}
