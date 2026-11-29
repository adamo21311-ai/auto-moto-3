// To add a language: create dictionaries/<code>.ts typed as Dictionary, then register it here.
export const locales = ["fr", "en"] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = "fr";
export const LOCALE_COOKIE = "locale";

export const localeNames: Record<Locale, string> = { fr: "Français", en: "English" };
export const intlLocales: Record<Locale, string> = { fr: "fr-FR", en: "en-GB" };

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (locales as readonly string[]).includes(value);
}
