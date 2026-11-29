import { ButtonLink } from "@/components/ui/button";
import { Logo } from "@/components/ui/logo";
import { getI18n } from "@/i18n/server";

export default async function NotFound() {
  const { t } = await getI18n();
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 px-4 text-center">
      <Logo />
      <h1 className="mt-6 text-[26px] font-bold text-navy-900">{t.errors.pageNotFound}</h1>
      <p className="max-w-[44ch] text-[15px] text-mute">{t.errors.pageNotFoundBody}</p>
      <ButtonLink href="/">{t.errors.backHome}</ButtonLink>
    </div>
  );
}
