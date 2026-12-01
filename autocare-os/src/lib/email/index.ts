import "server-only";

/**
 * Transactional e-mail behind a provider interface, so the vendor can be swapped without touching callers.
 * Configure with EMAIL_PROVIDER ("resend" or "smtp"), RESEND_API_KEY or SMTP_URL, and EMAIL_FROM.
 * Without configuration, sendEmail() reports { sent: false } and callers show the link in the UI instead.
 */
export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export interface EmailProvider {
  name: string;
  send(message: EmailMessage): Promise<void>;
}

const resend: EmailProvider = {
  name: "resend",
  async send(message) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [message.to], subject: message.subject, html: message.html, text: message.text }),
    });
    if (!res.ok) throw new Error(`resend ${res.status}`);
  },
};

/** Any SMTP server (OVH, Brevo, Google Workspace, Mailpit in local…): SMTP_URL=smtp(s)://user:pass@host:port */
const smtp: EmailProvider = {
  name: "smtp",
  async send(message) {
    const { createTransport } = await import("nodemailer");
    const transport = createTransport(process.env.SMTP_URL!);
    await transport.sendMail({ from: process.env.EMAIL_FROM, to: message.to, subject: message.subject, text: message.text, html: message.html });
  },
};

function provider(): EmailProvider | null {
  const name = process.env.EMAIL_PROVIDER ?? (process.env.RESEND_API_KEY ? "resend" : process.env.SMTP_URL ? "smtp" : "");
  if (!process.env.EMAIL_FROM) return null;
  if (name === "resend" && process.env.RESEND_API_KEY) return resend;
  if (name === "smtp" && process.env.SMTP_URL) return smtp;
  return null;
}

export function isEmailConfigured() {
  return provider() !== null;
}

export async function sendEmail(message: EmailMessage): Promise<{ sent: boolean }> {
  const p = provider();
  if (!p) return { sent: false };
  try {
    await p.send(message);
    return { sent: true };
  } catch (e) {
    console.error("[email]", p.name, (e as Error).message);
    return { sent: false };
  }
}

export function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
