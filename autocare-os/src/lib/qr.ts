import "server-only";
import { randomBytes } from "node:crypto";
import QRCode from "qrcode";
import { env } from "./env";

export const newQrToken = () => randomBytes(24).toString("base64url");
export const qrUrl = (token: string) => `${env.appUrl}/q/${token}`;

export async function qrSvg(token: string): Promise<string> {
  return QRCode.toString(qrUrl(token), { type: "svg", errorCorrectionLevel: "M", margin: 2, color: { dark: "#0a1a3f", light: "#ffffff" } });
}
