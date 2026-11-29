import "server-only";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import { defaultLocale, isLocale, LOCALE_COOKIE, locales, type Locale } from "./config";
import { getDictionaryFor } from "./dictionaries";

export const getLocale = cache(async (): Promise<Locale> => {
  const cookieValue = (await cookies()).get(LOCALE_COOKIE)?.value;
  if (isLocale(cookieValue)) return cookieValue;
  const accept = (await headers()).get("accept-language") ?? "";
  for (const part of accept.split(",")) {
    const code = part.trim().slice(0, 2).toLowerCase();
    if ((locales as readonly string[]).includes(code)) return code as Locale;
  }
  return defaultLocale;
});

export async function getI18n() {
  const locale = await getLocale();
  return { locale, t: getDictionaryFor(locale) };
}
