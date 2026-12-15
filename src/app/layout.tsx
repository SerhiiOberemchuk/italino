import type { Metadata, Viewport } from "next";
import { Onest, Playfair_Display } from "next/font/google";
// Глобальні стилі — до компонентів: їхні CSS-модулі мають перекривати глобальні.
import "./globals.css";
import Script from "next/script";
import { Analytics } from "@/components/analytics/analytics";
import { AttributionCapture } from "@/components/analytics/attribution-capture";
import { CONSENT_DEFAULTS_SCRIPT } from "@/components/analytics/consent-defaults";
import { AnnouncementBar } from "@/components/layout/announcement-bar";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { StoreHydrator } from "@/components/store-hydrator";
import { SCHEDULE_COPY } from "@/lib/shipping/schedule";
import { publicSiteUrl } from "@/lib/site-url";
import { STORE } from "@/lib/store";
import { merchantPolicies } from "@/lib/seo/merchant-policies";

// Display: високий контраст штрихів у дусі італійських дідонів (Bodoni), з повною українською кирилицею.
const display = Playfair_Display({
  subsets: ["latin", "cyrillic"],
  style: ["normal", "italic"],
  variable: "--font-playfair",
  display: "swap",
});

// Body/UI: нейтральний сучасний гротеск, не сперечається із заголовками.
const body = Onest({
  subsets: ["latin", "cyrillic"],
  variable: "--font-onest",
  display: "swap",
});

const siteUrl = publicSiteUrl();
const policies = merchantPolicies(siteUrl);

const storeJsonLd = {
  "@context": "https://schema.org",
  "@type": "OnlineStore",
  name: STORE.name,
  url: siteUrl.toString(),
  logo: new URL("/logo.png", siteUrl).toString(),
  legalName: STORE.legalName,
  taxID: STORE.taxId,
  email: STORE.email,
  telephone: STORE.phone,
  paymentAccepted: "Visa, Mastercard, ПРОСТІР, Apple Pay, Google Pay",
  hasMerchantReturnPolicy: policies.returnPolicy,
  hasShippingService: policies.shippingService,
  address: {
    "@type": "PostalAddress",
    streetAddress: "вул. Миру, будинок 2",
    addressLocality: "село Сатиїв",
    addressRegion: "Рівненська область",
    postalCode: "35610",
    addressCountry: "UA",
  },
};

export const metadata: Metadata = {
  metadataBase: siteUrl,
  title: {
    default: "Italino — сумки, пляшки, одяг і подарунки на щодень",
    template: "%s · Italino",
  },
  description:
    `Рюкзаки, сумки, пляшки, одяг і канцелярія від Italino. Відправка зі складу в Мілані ${SCHEDULE_COPY.dispatchEvery}, доставка Новою Поштою по всій Україні.`,
  openGraph: {
    type: "website",
    locale: "uk_UA",
    siteName: "Italino",
    images: [{ url: "/hero-oberem.webp", width: 1548, height: 1016, alt: "Italino — речі з Італії для кожного дня" }],
  },
};

// Сайт має лише світлу тему. Явний color-scheme блокує автоматичне
// «затемнення» сторінки браузером (Auto Dark Mode у Chrome/Edge).
export const viewport: Viewport = {
  colorScheme: "light",
  themeColor: "#fff7ee",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="uk" className={`${display.variable} ${body.variable}`}>
      <body>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(storeJsonLd).replace(/</g, "\\u003c") }} />
        <StoreHydrator />
        <AttributionCapture />
        {/* Згода Google — до gtag('config'), тому beforeInteractive. */}
        <Script id="ga-consent-default" strategy="beforeInteractive">{CONSENT_DEFAULTS_SCRIPT}</Script>
        <Analytics host={publicSiteUrl().hostname.replace(/^www\./, "")} />
        <AnnouncementBar />
        <SiteHeader />
        {children}
        <SiteFooter />
      </body>
    </html>
  );
}
