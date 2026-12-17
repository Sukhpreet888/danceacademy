import Link from "next/link";
import { requireAuth, homeFor } from "@/server/web/session";
import { prisma } from "@/server/db";
import { PageHeader, Section } from "@/components/app/page";
import { AccountForms } from "@/components/auth/account-forms";
import { fmtDateTime } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";

export const metadata = { title: "Account & security" };

export default async function AccountPage() {
  const a = await requireAuth();
  const sessions = await prisma.authSession.findMany({ where: { userId: a.user.id, revokedAt: null, expiresAt: { gt: new Date() } }, orderBy: { lastSeenAt: "desc" } });
  const home = await homeFor(a.user.id, a.user.isSuperAdmin);
  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <Link href={home} className="text-xs text-muted-foreground hover:text-foreground">← Back to workspace</Link>
      <PageHeader title="Account & security" description={a.user.email} />
      <AccountForms user={{ name: a.user.name, phone: a.user.phone ?? "", parentPhone: a.user.parentPhone ?? "", avatarUrl: a.user.avatarUrl ?? "" }} />
      <Section title="Active sessions" description="Devices currently signed in to your account." className="mt-6" flush>
        <ul className="divide-y">
          {sessions.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
              <div className="min-w-0"><div className="truncate">{s.userAgent?.slice(0, 80) ?? "Unknown device"}</div><div className="text-xs text-muted-foreground">{s.ip} · last active {fmtDateTime(s.lastSeenAt)}</div></div>
              {s.id === a.session.id && <Badge tone="green">This device</Badge>}
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}
