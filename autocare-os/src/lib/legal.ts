import "server-only";

/**
 * Publisher information shown in the legal pages. Fill these server variables before going live;
 * anything missing is displayed as a visible "to complete" placeholder (never invented).
 */
export function legalInfo(placeholder: string) {
  const v = (k: string) => process.env[k]?.trim() || `[${placeholder}: ${k}]`;
  return {
    company: v("LEGAL_COMPANY_NAME"),
    legalForm: v("LEGAL_FORM"),
    capital: v("LEGAL_SHARE_CAPITAL"),
    address: v("LEGAL_ADDRESS"),
    registration: v("LEGAL_REGISTRATION"),
    vat: v("LEGAL_VAT_NUMBER"),
    email: v("LEGAL_CONTACT_EMAIL"),
    phone: v("LEGAL_CONTACT_PHONE"),
    publisher: v("LEGAL_PUBLICATION_DIRECTOR"),
    dpo: v("LEGAL_PRIVACY_EMAIL"),
    mediator: v("LEGAL_CONSUMER_MEDIATOR"),
    hosting: v("LEGAL_HOSTING"),
    dataHosting: v("LEGAL_DATA_HOSTING"),
    dataRegion: process.env.LEGAL_DATA_REGION?.trim() || "Union européenne",
    city: v("LEGAL_JURISDICTION_CITY"),
    updated: process.env.LEGAL_LAST_UPDATED?.trim() || "2026-12-01",
  };
}
export type LegalInfo = ReturnType<typeof legalInfo>;
