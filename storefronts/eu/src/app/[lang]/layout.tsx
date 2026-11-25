import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Onest, Playfair_Display } from "next/font/google";
import { notFound } from "next/navigation";
import { copy, isLocale, languages } from "../../lib/messages";
import { LanguageSwitcher } from "../../components/language-switcher";
import { BagLink } from "../../components/bag";
import { checkoutSettings } from "../../lib/checkout-settings";
import "../globals.css";

const body = Onest({ subsets: ["latin"], variable: "--font-body", display: "swap" });
const display = Playfair_Display({ subsets: ["latin"], variable: "--font-display", display: "swap" });

export const viewport: Viewport = { colorScheme: "light", themeColor: "#fff7ee" };
export function generateStaticParams() {
  return Object.keys(languages).map((lang) => ({ lang }));
}

type Props = { params: Promise<{ lang: string }>; children: React.ReactNode };
export async function generateMetadata({ params }: Pick<Props, "params">): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  return { title: { default: "Italino Europe", template: "%s · Italino" }, description: copy[lang].intro,
    robots: { index: false, follow: false } };
}

export default async function Layout({ params, children }: Props) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const t = copy[lang];
  const settings = checkoutSettings();
  const policies = settings?.policies[lang];
  return <html lang={lang} className={`${body.variable} ${display.variable}`}>
    <body>
      <div className="announcement">{t.shipping}</div>
      <header className="site-header">
        <div className="wrap bar">
          <Link className="brand" href={`/${lang}`} aria-label="Italino">italino<span>.</span></Link>
          <nav className="nav">
            <Link href={`/${lang}#collection`}>{t.shop}</Link>
            <BagLink locale={lang} />
            <LanguageSwitcher locale={lang} />
          </nav>
        </div>
      </header>
      {children}
      <footer className="site-footer"><div className="wrap">
        <strong>Italino Europe</strong>
        {settings && policies && <div className="policies">
          <span>{settings.seller}</span><a href={policies.terms}>{t.terms}</a>
          <a href={policies.returns}>{t.returns}</a><a href={policies.privacy}>{t.privacy}</a>
        </div>}
      </div></footer>
    </body>
  </html>;
}
