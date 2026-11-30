import { Card, CardHeader, PageHeader } from "@/components/ui/card";
import { Notice } from "@/components/ui/feedback";
import { getI18n } from "@/i18n/server";
import { getAppContext } from "@/lib/context";
import { can } from "@/lib/types";
import { DeleteOrganization, OrganizationForm, PasswordForm, ProfileForm } from "./client";

export async function generateMetadata() {
  return { title: (await getI18n()).t.settings.title };
}

export default async function SettingsPage() {
  const { t, locale } = await getI18n();
  const { org, role, profile, user } = await getAppContext();
  const admin = can.admin(role);
  return (
    <div className="mx-auto max-w-[860px]">
      <PageHeader title={t.settings.title} />
      <div className="flex flex-col gap-6">
        <Card>
          <CardHeader title={t.settings.profile} />
          <div className="p-5"><ProfileForm fullName={profile?.full_name ?? ""} locale={profile?.locale ?? locale} email={user.email ?? ""} emailNotifications={profile?.email_notifications ?? true} /></div>
        </Card>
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
