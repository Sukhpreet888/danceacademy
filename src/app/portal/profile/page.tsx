import { getPortal } from "@/server/web/session";
import { KV, PageHeader, Section } from "@/components/app/page";
import { InlineFormClient } from "@/components/portal/profile-form";
import { PrefToggle } from "@/components/portal/prefs";
import { fmtDay } from "@/lib/utils";

export const metadata = { title: "Profile" };

export default async function PortalProfile() {
  const p = await getPortal();
  const [s, prefs] = await p.db((tx) => Promise.all([
    tx.student.findUniqueOrThrow({ where: { id: p.student.id }, include: { guardians: true } }),
    tx.notificationPreference.findMany({ where: { studentId: p.student.id } }),
  ]));
  const on = (ch: string, cat: string) => prefs.find((x) => x.channel === ch && x.category === cat)?.optedIn ?? true;
  return (
    <>
      <PageHeader title="My profile" description="Your organisation manages your name, enrolments and fees. You can update your contact details here." />
      <div className="grid gap-6 lg:grid-cols-2">
        <Section title="Details on record">
          <KV items={[["Name", s.fullName], ["Student ID", s.studentCode], ["Email", s.email ?? "—"], ["Date of birth", s.dateOfBirth ? fmtDay(s.dateOfBirth) : "—"], ["Guardian", s.guardians[0] ? `${s.guardians[0].name} · ${s.guardians[0].phone ?? ""}` : "—"]]} />
        </Section>
        <Section title="Contact details">
          <InlineFormClient initial={{ phone: s.phone ?? "", addressLine: s.addressLine ?? "", city: s.city ?? "", state: s.state ?? "", postalCode: s.postalCode ?? "", photoUrl: s.photoUrl ?? "" }} />
        </Section>
        <Section title="Communication preferences" description="Cancellations, reschedules and receipts are essential and always sent." className="lg:col-span-2" flush>
          <table className="w-full text-sm">
            <thead><tr className="border-b text-left text-xs text-muted-foreground"><th className="px-5 py-2 font-medium">Message type</th>{["EMAIL", "WHATSAPP", "SMS", "IN_APP"].map((c) => <th key={c} className="px-3 py-2 text-center font-medium">{c === "IN_APP" ? "In-app" : c[0] + c.slice(1).toLowerCase()}</th>)}</tr></thead>
            <tbody>
              {([["REMINDER", "Class & fee reminders"], ["MARKETING", "News & announcements"]] as const).map(([cat, label]) => (
                <tr key={cat} className="border-b last:border-0"><td className="px-5 py-3">{label}</td>{(["EMAIL", "WHATSAPP", "SMS", "IN_APP"] as const).map((ch) => <td key={ch} className="px-3 py-3 text-center"><PrefToggle channel={ch} category={cat} on={on(ch, cat)} /></td>)}</tr>
              ))}
            </tbody>
          </table>
        </Section>
      </div>
    </>
  );
}
