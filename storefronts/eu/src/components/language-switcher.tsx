"use client";

import { usePathname, useRouter } from "next/navigation";
import { copy, isLocale, languages, type Locale } from "../lib/messages";

export function LanguageSwitcher({ locale }: { locale: Locale }) {
  const router = useRouter();
  const path = usePathname();
  return <select aria-label={copy[locale].language} value={locale} onChange={({ target }) => {
    if (isLocale(target.value)) router.push(path.replace(/^\/[^/]+/, `/${target.value}`));
  }}>
    {Object.entries(languages).map(([code, name]) => <option key={code} value={code} lang={code}>{name}</option>)}
  </select>;
}
