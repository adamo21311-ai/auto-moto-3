import type { LegalInfo } from "@/lib/legal";
import type { LegalDoc } from "./legal.fr";

// English version of the templates. The French version prevails for French customers. Have both reviewed by a lawyer.
export function legalEn(i: LegalInfo): Record<"notice" | "privacy" | "terms", LegalDoc> {
  return {
    notice: {
      title: "Legal notice",
      sections: [
        { title: "Publisher", body: [`${i.company}, ${i.legalForm} with a share capital of ${i.capital}`, `Registered office: ${i.address}`, `Registration: ${i.registration} — VAT: ${i.vat}`, `Contact: ${i.email} — ${i.phone}`] },
        { title: "Publication director", body: [i.publisher] },
        { title: "Hosting", body: [`Application: ${i.hosting}`, `Database and files: ${i.dataHosting}. Data is hosted in: ${i.dataRegion}.`] },
        { title: "Intellectual property", body: ["The AutoCare OS brand, interface and code are protected. Any reproduction without permission is prohibited."] },
      ],
    },
    privacy: {
      title: "Privacy policy",
      sections: [
        { title: "Who is responsible for your data?", body: [
          `${i.company} (${i.address}) is the controller of AutoCare OS account data (name, email, encrypted password, preferences, billing).`,
          "For the data you record about your fleet (vehicles, drivers, documents, photos, reports), your organization is the controller and AutoCare OS acts as a processor under Article 28 GDPR: we only use it to provide the service. A data processing agreement (DPA) is available on request.",
          `Privacy contact: ${i.dpo}`,
        ] },
        { title: "Data we collect", body: [
          "Account: name, email address, password (stored encrypted, never readable), language, notification preferences.",
          "Organization and fleet: vehicles (plate, characteristics, mileage, photos), maintenance, expenses, documents, drivers (name, contact, license), change history.",
          "QR code reports: the report, photos, and any name or contact the driver chooses to leave.",
          "AutoScan: the plate photo taken, the plate read and the lookup result.",
          "Subscription: payments are processed by Stripe. AutoCare OS never sees your card number.",
          "Technical security logs (IP address, date) kept by our hosting providers.",
        ] },
        { title: "Purposes and legal bases", body: [
          "Providing the service and managing your account: performance of the contract.",
          "Billing and accounting: legal obligation.",
          "Security, abuse prevention and service improvement: legitimate interest.",
          "Notification emails: performance of the contract; you can turn them off at any time in Settings.",
          "No data is sold or used for advertising.",
        ] },
        { title: "Artificial intelligence", body: [
          "Invoice reading, plate reading and report writing may use AI services (Anthropic, Plate Recognizer). Files are sent only to produce the requested result.",
          "No decision with legal effects is taken automatically: every result is subject to your confirmation.",
        ] },
        { title: "Recipients and processors", body: [
          "Supabase (database, authentication, files), Vercel (application hosting), Stripe (payments), Resend (email), Anthropic (AI), Plate Recognizer (plate reading), and the vehicle data source your organization chose, if any.",
          "Some of these providers are located outside the European Union. Transfers rely on the European Commission's standard contractual clauses or the EU–US Data Privacy Framework.",
        ] },
        { title: "Retention", body: [
          "Account and fleet data: for the whole subscription, then deleted within 30 days after the account or organization is deleted (backups erased within 90 days).",
          "Invoices: 10 years (accounting obligation).",
          "QR code reports and photos: as long as the organization keeps them; deleting the vehicle deletes them.",
        ] },
        { title: "Your rights", body: [
          "You have the right to access, rectify, erase, restrict, object to and port your data.",
          "In Settings > My data you can download your data and delete your account. For any other request, write to " + i.dpo + ".",
          "You may lodge a complaint with your data protection authority (in France, the CNIL).",
        ] },
        { title: "Cookies", body: [
          "AutoCare OS only uses strictly necessary cookies: the sign-in session, the chosen language and the active organization. No advertising or analytics cookies are set, so no consent is required.",
        ] },
        { title: "Security", body: [
          "Encrypted connections (HTTPS), strict database-level isolation of each organization's data, private files only reachable through temporary links, audit log of important operations.",
        ] },
        { title: "Updates", body: [`Last updated: ${i.updated}.`] },
      ],
    },
    terms: {
      title: "Terms of service and sale",
      sections: [
        { title: "1. Purpose", body: [`These terms govern the use of AutoCare OS, an online vehicle management service published by ${i.company}, and paid subscriptions.`] },
        { title: "2. Account", body: [
          "Sign-up is open to adults and businesses. You are responsible for keeping your password confidential and for actions taken from your account.",
          "Each organization has a private workspace. Its owners and admins manage their team's access.",
        ] },
        { title: "3. Plans, prices and trial", body: [
          "The Starter, Pro and Business plans are described on the Pricing page with their limits and features. Prices are in euros, including taxes for consumers.",
          "A free trial with no card is offered when the organization is created. When it ends, your data remains viewable but adding data requires a subscription.",
        ] },
        { title: "4. Payment, renewal and cancellation", body: [
          "Subscriptions are monthly, paid in advance by card via Stripe, and renew automatically.",
          "You can change plans or cancel at any time from the Subscription page. Cancellation takes effect at the end of the current period; started periods are not refunded unless the law provides otherwise.",
          "If a payment fails, adding data may be suspended after 7 days.",
        ] },
        { title: "5. Right of withdrawal (consumers)", body: [
          "Consumers may withdraw within 14 days of subscribing by writing to " + i.email + ". By requesting immediate access, you agree to pay for the service provided until withdrawal.",
        ] },
        { title: "6. Use of the service", body: [
          "You agree to record only data you are entitled to process, including your drivers' data; you must inform drivers about the QR code reports.",
          "AutoScan does not access national vehicle registries. Vehicle characteristics are only looked up in authorized sources; otherwise you complete the record.",
        ] },
        { title: "7. Artificial intelligence and alerts", body: [
          "AI results (invoice reading, reports) and alerts are management aids. They may contain errors, must be checked and are never a mechanical diagnosis or professional advice.",
          "Maintenance due dates shown are the ones you enter. Following the manufacturer's schedule and regulatory obligations (inspections, insurance) remains your responsibility.",
        ] },
        { title: "8. Availability and liability", body: [
          `${i.company} uses reasonable means to keep the service available and secure, without guaranteeing uninterrupted operation. For businesses, liability is limited to the amount paid over the last 12 months, except in case of gross negligence or fraud.`,
        ] },
        { title: "9. Data", body: [
          "You remain the owner of your data. You can export it at any time according to your plan and delete your account from the settings. Personal data processing is described in the privacy policy.",
        ] },
        { title: "10. Mediation and governing law", body: [
          `These terms are governed by French law. Consumers may use the consumer mediator free of charge: ${i.mediator}, or the European online dispute resolution platform.`,
          `For businesses, the courts of ${i.city} have exclusive jurisdiction.`,
          `Last updated: ${i.updated}.`,
        ] },
      ],
    },
  };
}
