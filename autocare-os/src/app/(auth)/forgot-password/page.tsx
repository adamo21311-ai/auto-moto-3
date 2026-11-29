import { getI18n } from "@/i18n/server";
import { ForgotForm } from "../forms";

export async function generateMetadata() {
  return { title: (await getI18n()).t.auth.forgotTitle };
}

export default function ForgotPage() {
  return <ForgotForm />;
}
