import { SubNav } from "@/components/app/sub-nav";
import { LogOut, UserMinus } from "lucide-react";
import { Card, CardHeader, PageHeader } from "@/components/ui/card";
import { ConfirmAction } from "@/components/ui/client";
import { Badge, Notice } from "@/components/ui/feedback";
import { getI18n } from "@/i18n/server";
import { fmt, formatDate } from "@/i18n/format";
import { getAppContext } from "@/lib/context";
import { can, MEMBER_ROLES, type MemberRole } from "@/lib/types";
import { removeMember, revokeInvitation } from "./actions";
import { InviteForm, RoleSelect } from "./client";

export async function generateMetadata() {
  return { title: (await getI18n()).t.team.title };
}

export default async function TeamPage() {
  const { t, locale } = await getI18n();
  const { supabase, org, role, user, subscription } = await getAppContext();
  const admin = can.admin(role);

  const [{ data: memberRows }, { data: invites }] = await Promise.all([
    supabase.from("organization_members").select("user_id, role, created_at").eq("organization_id", org.id).order("created_at"),
    admin
      ? supabase.from("organization_invitations").select("id, email, role, expires_at").eq("organization_id", org.id).is("accepted_at", null).order("created_at", { ascending: false })
      : Promise.resolve({ data: [] }),
  ]);
  const members = (memberRows ?? []) as Array<{ user_id: string; role: MemberRole; created_at: string }>;
  const { data: people } = await supabase.from("profiles").select("id, full_name, email").in("id", members.map((m) => m.user_id));
  const byId = new Map((people ?? []).map((p: { id: string; full_name: string | null; email: string | null }) => [p.id, p]));
  const managers = members.filter((m) => m.role !== "viewer").length;
  const owners = members.filter((m) => m.role === "owner").length;
  const plan = subscription?.plan;
  const pending = (invites ?? []) as Array<{ id: string; email: string; role: MemberRole; expires_at: string }>;

  return (
    <div className="mx-auto max-w-[960px]">
      <PageHeader sub={<SubNav group="account" />} title={t.team.title} description={t.team.subtitle} />
      {!admin ? <Notice tone="info" className="mb-6">{t.team.readOnly}</Notice> : null}

      <Card className="mb-6">
        <CardHeader title={t.team.members} description={plan ? fmt(t.team.seats, { members: members.length, memberLimit: plan.member_limit, managers, managerLimit: plan.manager_limit }) : undefined} />
        <ul className="divide-y divide-line">
          {members.map((m) => {
            const p = byId.get(m.user_id);
            const self = m.user_id === user.id;
            const editable = admin && !self && (m.role !== "owner" || role === "owner");
            return (
              <li key={m.user_id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-navy-100 text-[13px] font-bold text-navy-700">
                  {(p?.full_name || p?.email || "?").slice(0, 1).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] font-semibold text-ink">{p?.full_name || p?.email}{self ? <span className="ms-1.5 font-normal text-mute">({t.team.you})</span> : null}</p>
                  <p className="truncate text-[12.5px] text-mute">{p?.email}</p>
                </div>
                {editable ? (
                  <div className="flex items-center gap-2">
                    <RoleSelect userId={m.user_id} role={m.role} allowOwner={role === "owner"} />
                    <ConfirmAction action={removeMember.bind(null, m.user_id)} label={t.team.remove} message={t.team.confirmRemove} variant="ghost" size="sm" icon={<UserMinus className="h-4 w-4" />} />
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <Badge tone={m.role === "owner" ? "info" : "neutral"}>{t.roles[m.role]}</Badge>
                    {self && !(m.role === "owner" && owners === 1) ? <ConfirmAction action={removeMember.bind(null, m.user_id)} label={t.team.leave} message={t.team.confirmLeave} variant="ghost" size="sm" icon={<LogOut className="h-4 w-4" />} /> : null}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </Card>

      {admin ? (
        <>
          <Card className="mb-6">
            <CardHeader title={t.team.invite} />
            <div className="p-5"><InviteForm /></div>
          </Card>
          <Card className="mb-6">
            <CardHeader title={t.team.pending} />
            {pending.length === 0 ? (
              <p className="px-5 py-6 text-[14px] text-mute">{t.team.noPending}</p>
            ) : (
              <ul className="divide-y divide-line">
                {pending.map((i) => {
                  const expired = new Date(i.expires_at) < new Date();
                  return (
                    <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
                      <div className="min-w-0">
                        <p className="truncate text-[14px] font-semibold text-ink">{i.email}</p>
                        <p className="text-[12.5px] text-mute">{t.roles[i.role]} · {expired ? t.errors.invitationExpired : fmt(t.team.expires, { date: formatDate(i.expires_at, locale) })}</p>
                      </div>
                      <ConfirmAction action={revokeInvitation.bind(null, i.id)} label={t.team.revoke} message={i.email} variant="ghost" size="sm" />
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </>
      ) : null}

      <Card>
        <CardHeader title={t.team.rolesTitle} />
        <dl className="divide-y divide-line">
          {MEMBER_ROLES.map((r) => (
            <div key={r} className="flex flex-col gap-0.5 px-5 py-3 sm:flex-row sm:gap-4">
              <dt className="text-[14px] font-semibold text-ink sm:w-40">{t.roles[r]}</dt>
              <dd className="text-[14px] text-ink-soft">{t.roleHints[r]}</dd>
            </div>
          ))}
        </dl>
      </Card>
    </div>
  );
}
