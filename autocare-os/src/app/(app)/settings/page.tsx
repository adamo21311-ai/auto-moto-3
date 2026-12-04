import { SubNav } from "@/components/app/sub-nav";
import { Card, CardHeader, PageHeader } from "@/components/ui/card";
import { mutedTypes, NOTIFICATION_TYPES } from "@/lib/notifications";
import { NotificationPrefsForm } from "./notification-prefs";
import { Notice } from "@/components/ui/feedback";
import { getI18n } from "@/i18n/server";
import { getAppContext } from "@/lib/context";
import { can } from "@/lib/types";
import { Download } from "lucide-react";
import { DeleteAccount, DeleteOrganization, OrganizationForm, PasswordForm, ProfileForm } from "./client";

export async function generateMetadata() {
  return { title: (await getI18n()).t.settings.title };
}

export default async function SettingsPage() {
  const { t, locale } = await getI18n();
  const { org, role, profile, user } = await getAppContext();
  const admin = can.admin(role);
  return (
    <div className="mx-auto max-w-[860px]">
      <PageHeader sub={role === "driver" ? undefined : <SubNav group="account" />} title={t.settings.title} />
      <div className="flex flex-col gap-6">
        <Card>
          <CardHeader title={t.settings.profile} />
          <div className="p-5"><ProfileForm fullName={profile?.full_name ?? ""} locale={profile?.locale ?? locale} email={user.email ?? ""} emailNotifications={profile?.email_notifications ?? true} /></div>
        </Card>
        {role === "driver" ? null : (
          <Card>
            <CardHeader title={t.xPrefs.title} description={t.xPrefs.help} />
            <div className="p-5">
              <NotificationPrefsForm types={NOTIFICATION_TYPES} appOff={mutedTypes(profile?.notification_prefs, "app")} emailOff={mutedTypes(profile?.notification_prefs, "email")} emailEnabled={profile?.email_notifications ?? true} />
            </div>
          </Card>
        )}
        <Card>
          <CardHeader title={t.settings.security} />
          <div className="p-5"><PasswordForm /></div>
        </Card>
        <Card>
          <CardHeader title={t.settings.organization} description={`${t.auth.accountTypes[org.account_type]} · ${t.roles[role]}`} />
          <div className="flex flex-col gap-4 p-5">
            {!admin ? <Notice tone="info">{t.settings.readOnly}</Notice> : null}
            <OrganizationForm org={org} disabled={!admin} />
          </div>
        </Card>
        <Card>
          <CardHeader title={t.myData.title} description={t.myData.body} />
          <div className="flex flex-col gap-4 p-5">
            <div>
              <a href="/api/me/export" className="inline-flex h-11 items-center gap-2 rounded-[10px] border border-line-strong px-4 text-[14px] font-semibold text-ink hover:bg-canvas"><Download className="h-4 w-4" />{t.myData.export}</a>
              <p className="mt-1.5 text-[12.5px] text-mute">{t.myData.exportHint}</p>
            </div>
            <div className="border-t border-line pt-4"><DeleteAccount /></div>
          </div>
        </Card>
        {can.owner(role) ? (
          <Card className="border-danger-100">
            <CardHeader title={<span className="text-danger-700">{t.settings.dangerZone}</span>} description={t.settings.deleteOrgBody} />
            <div className="p-5"><DeleteOrganization name={org.name} /></div>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
