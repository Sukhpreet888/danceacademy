"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Pencil } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { FormDialog, type Field, type Values } from "@/components/app/form";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import * as A from "@/server/actions/org";
import { PERMISSIONS } from "@/lib/permissions";

type Opt = { value: string; label: string };
const btn = (label: string, edit?: boolean, variant: "default" | "outline" = "default") =>
  edit ? <Button variant="outline" size="sm"><Pencil /> {label}</Button> : <Button variant={variant} size="sm"><Plus /> {label}</Button>;

export function ServiceDialog({ slug, id, initial, trigger }: { slug: string; id?: string; initial?: Values; trigger?: React.ReactNode }) {
  const router = useRouter();
  return (
    <FormDialog
      title={id ? "Edit service" : "New service"}
      description="A service is a course or programme you offer. Batches are created under it."
      trigger={trigger ?? btn(id ? "Edit" : "New service", !!id)}
      wide
      initial={initial ?? { status: "ACTIVE", demoAvailable: true, durationUnit: "MONTHS" }}
      fields={[
        { name: "name", label: "Service name", required: true, placeholder: "French Language" },
        { name: "category", label: "Category", placeholder: "Languages" },
        { name: "description", label: "Description", type: "textarea" },
        { name: "durationValue", label: "Course duration", type: "number", min: 1 },
        { name: "durationUnit", label: "Duration unit", type: "select", required: true, options: [{ value: "WEEKS", label: "Weeks" }, { value: "MONTHS", label: "Months" }, { value: "HOURS", label: "Hours" }, { value: "SESSIONS", label: "Sessions" }] },
        { name: "priceFrom", label: "Price from", type: "money" },
        { name: "pricingNote", label: "Pricing note", placeholder: "EMI available" },
        { name: "imageUrl", label: "Service image", type: "image" },
        { name: "demoAvailable", label: "Demo classes", type: "switch", placeholder: "Allow demo bookings" },
        { name: "status", label: "Status", type: "select", required: true, options: [{ value: "ACTIVE", label: "Active" }, { value: "INACTIVE", label: "Inactive (hidden)" }, { value: "ARCHIVED", label: "Archived" }] },
      ]}
      action={(v) => A.upsertServiceAction(slug, id ?? null, v)}
      onDone={(d) => { if (!id && d?.id) router.push(`/o/${slug}/batches?service=${d.id}`); }}
    />
  );
}

export function BatchDialog({ slug, id, initial, services, staff, feePlans, trigger }: { slug: string; id?: string; initial?: Values; services: Opt[]; staff: Opt[]; feePlans: Opt[]; trigger?: React.ReactNode }) {
  const router = useRouter();
  const today = new Date().toISOString().slice(0, 10);
  const fields: Field[] = [
    { name: "serviceId", label: "Service", type: "select", required: true, options: services },
    { name: "name", label: "Batch name", required: true, placeholder: "A1 Evening Batch" },
    { name: "code", label: "Code", placeholder: "FR-A1-E" },
    { name: "status", label: "Status", type: "select", required: true, options: ["UPCOMING", "ACTIVE", "COMPLETED", "CANCELLED", "ARCHIVED"].map((s) => ({ value: s, label: s[0] + s.slice(1).toLowerCase() })) },
    { name: "description", label: "Description", type: "textarea" },
    { name: "startDate", label: "Start date", type: "date", required: true },
    { name: "endDate", label: "End date", type: "date" },
    { name: "capacity", label: "Maximum capacity", type: "number", required: true, min: 1 },
    { name: "fee", label: "Batch fee (total)", type: "money", required: true },
    { name: "feePlanId", label: "Default fee structure", type: "select", options: feePlans, placeholder: "Choose at enrolment" },
    { name: "primaryInstructorId", label: "Primary instructor", type: "select", options: staff, placeholder: "Unassigned" },
    { name: "deliveryMode", label: "Delivery", type: "select", required: true, options: [{ value: "OFFLINE", label: "In person" }, { value: "ONLINE", label: "Online" }, { value: "HYBRID", label: "Hybrid" }] },
    { name: "location", label: "Location", when: (v) => v.deliveryMode !== "ONLINE", placeholder: "Room 1, Main campus" },
    { name: "meetingUrl", label: "Online meeting link", type: "url", when: (v) => v.deliveryMode !== "OFFLINE", placeholder: "https://meet.google.com/…" },
    { name: "demoAvailable", label: "Demo availability", type: "switch", placeholder: "Accept demo bookings" },
    { name: "demoSeatsPerSession", label: "Demo seats per class", type: "number", min: 0, when: (v) => !!v.demoAvailable },
  ];
  if (!id) {
    fields.push(
      { name: "_s", label: "Recurring class schedule", type: "section" },
      { name: "scheduleDays", label: "Class days", type: "days", span: 2 },
      { name: "scheduleStart", label: "Class start time", type: "time" },
      { name: "scheduleEnd", label: "Class end time", type: "time" },
    );
  }
  return (
    <FormDialog
      title={id ? "Edit batch" : "New batch"}
      description={id ? undefined : "Classes are generated automatically from the recurring schedule and checked for instructor conflicts."}
      trigger={trigger ?? btn(id ? "Edit" : "New batch", !!id)}
      wide
      initial={initial ?? { status: "UPCOMING", deliveryMode: "OFFLINE", demoAvailable: true, demoSeatsPerSession: 2, capacity: 15, startDate: today, scheduleDays: [], serviceId: services[0]?.value }}
      fields={fields}
      action={(v) => A.upsertBatchAction(slug, id ?? null, v)}
      onDone={(d) => { if (!id && d?.id) router.push(`/o/${slug}/batches/${d.id}`); }}
    />
  );
}

export function ScheduleDialog({ slug, batchId, scheduleId, initial, staff, trigger }: { slug: string; batchId: string; scheduleId?: string; initial?: Values; staff: Opt[]; trigger?: React.ReactNode }) {
  return (
    <FormDialog
      title={scheduleId ? "Edit recurring schedule" : "Add recurring schedule"}
      description={scheduleId ? "Future classes without attendance are regenerated from the effective date. Cancelled or rescheduled classes are kept." : "Classes will be generated automatically up to your planning horizon."}
      trigger={trigger ?? btn(scheduleId ? "Edit" : "Add schedule", !!scheduleId, "outline")}
      initial={initial ?? { daysOfWeek: [], effectiveFrom: new Date().toISOString().slice(0, 10) }}
      fields={[
        { name: "daysOfWeek", label: "Days", type: "days", span: 2, required: true },
        { name: "startTime", label: "Start time", type: "time", required: true },
        { name: "endTime", label: "End time", type: "time", required: true },
        { name: "effectiveFrom", label: "Effective from", type: "date", required: true },
        { name: "effectiveUntil", label: "Until (optional)", type: "date" },
        { name: "instructorId", label: "Instructor", type: "select", options: staff, placeholder: "Batch primary instructor" },
        { name: "location", label: "Location override" },
      ]}
      action={(v) => (scheduleId ? A.updateScheduleAction(slug, scheduleId, v) : A.addScheduleAction(slug, batchId, v))}
    />
  );
}

export interface StudentLoginInfo { hasLogin: boolean; loginEmail: string | null; canManage: boolean }

function loginFields(login: StudentLoginInfo, withSection: boolean): Field[] {
  return [
    ...(withSection ? [{ name: "_login", label: "Portal login", type: "section" as const }] : []),
    { name: "loginEmail", label: "Login email", type: "email", placeholder: login.hasLogin ? undefined : "Enter an email to create a login" },
    { name: "newPassword", label: login.hasLogin ? "New password" : "Password", type: "text", placeholder: login.hasLogin ? "Leave blank to keep the current one" : "Leave blank to generate one", help: "At least 8 characters with a letter and a number." },
    { name: "emailLogin", label: "Email the login details to the student", type: "switch", span: 2, when: (v) => !!v.newPassword || (!login.hasLogin && !!v.loginEmail) },
  ];
}

/** Shows the student's current (staff-set) password on demand. Each reveal is audited. */
export function PasswordReveal({ slug, studentId }: { slug: string; studentId: string }) {
  const [state, setState] = useState<{ password: string | null; reason: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const msg: Record<string, string> = {
    NOT_STORED: "Not available. The student set this password themselves, or it was set before passwords could be viewed. Set a new one below to make it viewable.",
    NOT_CONFIGURED: "Viewing passwords isn't switched on for this site (STUDENT_PASSWORD_KEY is missing).",
    NO_LOGIN: "This student has no portal login yet.",
  };
  return (
    <div className="col-span-2 flex flex-wrap items-center gap-3 rounded-md border bg-muted/40 px-3 py-2 text-sm">
      <span className="text-muted-foreground">Current password:</span>
      {state?.password ? <span className="font-mono font-semibold">{state.password}</span> : state ? <span className="text-xs text-muted-foreground">{msg[state.reason ?? ""] ?? "Not available."}</span> : <span className="font-mono tracking-widest">••••••••</span>}
      {state?.password ? (
        <>
          <Button type="button" variant="ghost" size="sm" onClick={() => { void navigator.clipboard.writeText(state.password!); toast.success("Password copied"); }}>Copy</Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => setState(null)}>Hide</Button>
        </>
      ) : !state && (
        <Button type="button" variant="outline" size="sm" loading={busy} onClick={async () => {
          setBusy(true);
          const r = await A.viewStudentPasswordAction(slug, studentId);
          setBusy(false);
          if (r.ok && r.data) setState(r.data); else if (!r.ok) toast.error(r.error);
        }}>Show password</Button>
      )}
    </div>
  );
}

export function StudentDialog({ slug, id, initial, trigger, login }: { slug: string; id?: string; initial?: Values; trigger?: React.ReactNode; login?: StudentLoginInfo }) {
  const router = useRouter();
  const [creds, setCreds] = useState<Credentials | null>(null);
  const withLogin = !!(id && login?.canManage);
  return (
    <>
    <FormDialog
      title={id ? "Edit student" : "Register student"}
      trigger={trigger ?? btn(id ? "Edit" : "Add student", !!id)}
      wide
      initial={{ ...(initial ?? {}), ...(withLogin ? { loginEmail: login!.loginEmail ?? "", newPassword: "", emailLogin: false } : {}) }}
      fields={[
        { name: "fullName", label: "Full name", required: true },
        { name: "dateOfBirth", label: "Date of birth", type: "date" },
        { name: "phone", label: "Phone", type: "tel" },
        { name: "email", label: "Email", type: "email" },
        { name: "photoUrl", label: "Profile photo", type: "image" },
        { name: "addressLine", label: "Address", span: 2 },
        { name: "city", label: "City" },
        { name: "state", label: "State" },
        { name: "postalCode", label: "PIN code" },
        ...(id ? [{ name: "status", label: "Status", type: "select" as const, options: ["DEMO_REQUESTED", "DEMO_SCHEDULED", "DEMO_ATTENDED", "ENROLLED", "ACTIVE", "ON_HOLD", "COMPLETED", "DROPPED"].map((s) => ({ value: s, label: s.replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase()) })) }] : []),
        { name: "_g", label: "Parent / guardian", type: "section" },
        { name: "guardianName", label: "Name" },
        { name: "guardianRelation", label: "Relation", placeholder: "Mother" },
        { name: "guardianPhone", label: "Phone", type: "tel" },
        { name: "guardianEmail", label: "Email", type: "email" },
        { name: "notes", label: "Internal notes", type: "textarea" },
        ...(withLogin ? loginFields(login!, true) : []),
      ]}
      action={(v) => (id ? (withLogin ? A.updateStudentWithLoginAction(slug, id, v) : A.updateStudentAction(slug, id, v)) : A.createStudentAction(slug, v))}
      onDone={(d) => {
        const x = d as { id?: string; creds?: Credentials | null } | undefined;
        if (!id && x?.id) router.push(`/o/${slug}/students/${x.id}`);
        if (x?.creds) setCreds(x.creds);
      }}
      after={withLogin && login!.hasLogin ? <PasswordReveal slug={slug} studentId={id!} /> : undefined}
    />
    {creds && <CredentialsDialog creds={creds} title="Login details saved" onClose={() => setCreds(null)} />}
    </>
  );
}

export interface BatchOpt { value: string; label: string; fee: number; feePlan?: { type: string; instalmentCount: number; registrationFee: number } | null; startDate: string }

export interface StudentOpt { value: string; label: string; email?: string | null; hasLogin?: boolean }
export interface Credentials { email: string; password: string; name: string; generated: boolean; emailDelivery?: "sent" | "not_configured" | "off" | "blocked" }

export function EnrolDialog({ slug, studentId, studentInfo, students, batches, trigger, demoId, title, open, onOpenChange }: { slug: string; studentId?: string; studentInfo?: { email?: string | null; hasLogin?: boolean }; students?: StudentOpt[]; batches: BatchOpt[]; trigger?: React.ReactNode; demoId?: string; title?: string; open?: boolean; onOpenChange?: (o: boolean) => void }) {
  const [custom, setCustom] = useState<{ dueDate: string; amount: string }[]>([{ dueDate: "", amount: "" }, { dueDate: "", amount: "" }]);
  const [planType, setPlanType] = useState<string>("");
  const [creds, setCreds] = useState<Credentials | null>(null);
  // Portal login can be created for enrolments of existing students (not for demo conversions).
  const loginOption = !demoId;
  const pick = (v: Values) => (studentId ? studentInfo : students?.find((x) => x.value === v.studentId));
  const hasLogin = (v: Values) => !!pick(v)?.hasLogin;
  // A student must be chosen when the dialog isn't opened from a student's profile or a demo booking.
  const needsStudent = !studentId && !demoId;
  const today = new Date().toISOString().slice(0, 10);
  function defaults(b: BatchOpt): Values {
    return {
      batchId: b.value, totalFee: String(b.fee / 100), planType: b.feePlan?.type ?? "ONE_TIME", instalmentCount: b.feePlan?.instalmentCount ?? 1,
      registrationFee: String((b.feePlan?.registrationFee ?? 0) / 100), discount: "0", scholarship: "0",
      firstDueDate: b.startDate > today ? b.startDate : today, enrolledOn: today, sendWelcome: true,
    };
  }
  const first = batches[0];
  const initial: Values = {
    ...(first ? defaults(first) : {}), ...(needsStudent ? { studentId: "" } : {}),
    createLogin: false, loginEmail: studentInfo?.email ?? "", loginPassword: "", emailLogin: true,
  };
  return (
    <>
    <FormDialog
      title={title ?? "Enrol in a batch"}
      description="Fee invoices are generated from the plan. Balances are always computed from recorded payments."
      trigger={open === undefined ? trigger ?? btn("Enrol student") : undefined}
      open={open}
      onOpenChange={onOpenChange}
      wide
      initial={initial}
      onValuesChange={(next, prev) => {
        setPlanType(String(next.planType ?? ""));
        // Picking a student pre-fills the login email from their profile.
        if (next.studentId !== prev.studentId && students) {
          const st = students.find((x) => x.value === next.studentId);
          next = { ...next, loginEmail: st?.email ?? "", createLogin: st?.hasLogin ? false : next.createLogin };
        }
        // Changing the batch refills that batch's fee defaults (keeps the chosen student).
        if (prev.batchId !== undefined && next.batchId !== prev.batchId) {
          const b = batches.find((x) => x.value === next.batchId);
          if (b) { const d = defaults(b); setPlanType(String(d.planType)); return { ...next, ...d }; }
        }
        return next;
      }}
      fields={[
        ...(needsStudent ? [{
          name: "studentId", label: "Student", type: "select" as const, required: true, span: 2 as const, placeholder: "Choose a student…", options: students ?? [],
          help: students && students.length === 0 ? "No students available. Register the student first under Students → Add student." : "Not listed? Register them first under Students → Add student.",
        }] : []),
        { name: "batchId", label: "Batch", type: "select", required: true, options: batches, span: 2 },
        { name: "planType", label: "Fee structure", type: "select", required: true, options: [{ value: "ONE_TIME", label: "One-time" }, { value: "MONTHLY", label: "Monthly" }, { value: "QUARTERLY", label: "Quarterly" }, { value: "CUSTOM", label: "Custom instalments" }] },
        { name: "instalmentCount", label: "Number of instalments", type: "number", min: 1, when: (v) => v.planType === "MONTHLY" || v.planType === "QUARTERLY" },
        { name: "totalFee", label: "Total course fee", type: "money", required: true },
        { name: "registrationFee", label: "Registration fee", type: "money" },
        { name: "discount", label: "Discount", type: "money" },
        { name: "scholarship", label: "Scholarship", type: "money" },
        { name: "discountReason", label: "Discount / scholarship reason", when: (v) => Number(v.discount) > 0 || Number(v.scholarship) > 0 },
        { name: "firstDueDate", label: "First due date", type: "date", when: (v) => v.planType !== "CUSTOM" },
        { name: "enrolledOn", label: "Enrolment date", type: "date" },
        { name: "sendWelcome", label: "Notify student", type: "switch", placeholder: "Send enrolment confirmation" },
        ...(loginOption ? [
          { name: "_login", label: "Student portal login", type: "section" as const },
          { name: "_hasLogin", label: "✓ This student already has a portal login — they sign in with their existing email and password.", type: "note" as const, when: (v: Values) => hasLogin(v) },
          { name: "createLogin", label: "Login credentials", type: "switch" as const, placeholder: "Create login so the student can sign in to the portal", span: 2 as const, when: (v: Values) => !hasLogin(v) && (!needsStudent || !!v.studentId) },
          { name: "loginEmail", label: "Login email", type: "email" as const, required: true, when: (v: Values) => !!v.createLogin && !hasLogin(v) },
          { name: "loginPassword", label: "Password", type: "text" as const, placeholder: "Leave blank to auto-generate", help: "At least 8 characters with a letter and a number. Shown once after saving.", when: (v: Values) => !!v.createLogin && !hasLogin(v) },
          { name: "emailLogin", label: "Send by email", type: "switch" as const, placeholder: "Email the login details to the student", span: 2 as const, when: (v: Values) => !!v.createLogin && !hasLogin(v) },
        ] : []),
      ]}
      onDone={(d) => { const c = (d as { credentials?: Credentials | null } | undefined)?.credentials; if (c) setCreds(c); }}
      action={async (v) => {
        if (needsStudent && !v.studentId) return { ok: false as const, error: "Choose the student to enrol.", fieldErrors: { studentId: "Required" } };
        if (v.createLogin && !hasLogin(v) && !String(v.loginEmail ?? "").trim()) return { ok: false as const, error: "Enter an email for the student's login.", fieldErrors: { loginEmail: "Required" } };
        const payload = {
          ...v, studentId: studentId ?? v.studentId,
          custom: v.planType === "CUSTOM" ? custom.filter((c) => c.dueDate && c.amount).map((c) => ({ dueDate: c.dueDate, amount: Number(c.amount) })) : undefined,
        };
        return demoId ? A.convertDemoAction(slug, demoId, payload) : A.enrolStudentAction(slug, payload);
      }}
    >
      {planType === "CUSTOM" && <CustomInstalments rows={custom} setRows={setCustom} />}
    </FormDialog>
    {creds && <CredentialsDialog creds={creds} onClose={() => setCreds(null)} />}
    </>
  );
}

/** Shows newly created portal credentials once, with copy-to-clipboard. */
/** "Login & password" dialog: view the current password, change login email/password, or create a login. */
export function StudentLoginActions({ slug, studentId, hasLogin, email, loginEmail }: { slug: string; studentId: string; hasLogin: boolean; email: string | null; loginEmail: string | null }) {
  const [creds, setCreds] = useState<Credentials | null>(null);
  const info: StudentLoginInfo = { hasLogin, loginEmail, canManage: true };
  return (
    <>
      <FormDialog<{ creds: Credentials | null }>
        title={hasLogin ? "Login & password" : "Create portal login"}
        description={hasLogin ? "Change the student's login email or set a new password. A new password signs the student out everywhere." : "The student signs in at the login page with this email and password."}
        trigger={<Button variant="outline" size="sm">{hasLogin ? "Login & password" : "Create login"}</Button>}
        initial={{ loginEmail: hasLogin ? loginEmail ?? "" : email ?? "", newPassword: "", emailLogin: !hasLogin }}
        fields={loginFields(info, false).map((f) => (f.name === "loginEmail" ? { ...f, required: !hasLogin, span: 2 as const } : f.name === "newPassword" ? { ...f, span: 2 as const } : f))}
        action={(v) => A.updateStudentLoginAction(slug, studentId, v)}
        submitLabel={hasLogin ? "Save" : "Create login"}
        onDone={(d) => d?.creds && setCreds(d.creds)}
      >
        {hasLogin && <PasswordReveal slug={slug} studentId={studentId} />}
      </FormDialog>
      {creds && <CredentialsDialog creds={creds} title={hasLogin ? "Login details saved" : undefined} onClose={() => setCreds(null)} />}
    </>
  );
}

export function CredentialsDialog({ creds, onClose, title }: { creds: Credentials; onClose: () => void; title?: string }) {
  const loginUrl = typeof window !== "undefined" ? `${window.location.origin}/login` : "/login";
  const text = `Student portal login for ${creds.name}\nLink: ${loginUrl}\nEmail: ${creds.email}\nPassword: ${creds.password}`;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title ?? "Portal login details"}</DialogTitle>
          <DialogDescription>Share these details with {creds.name}. The password is shown only now — it is stored securely (hashed) and can&apos;t be viewed again.</DialogDescription>
        </DialogHeader>
        <dl className="grid gap-3 rounded-lg border bg-muted/40 p-4 text-sm">
          <div><dt className="text-xs text-muted-foreground">Login link</dt><dd className="break-all font-medium">{loginUrl}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Email</dt><dd className="break-all font-mono">{creds.email}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Password{creds.generated ? " (generated)" : ""}</dt><dd className="font-mono text-base font-semibold">{creds.password}</dd></div>
        </dl>
        {creds.emailDelivery === "sent" && <p className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-900 dark:bg-emerald-500/10 dark:text-emerald-200">✓ These details have been emailed to {creds.email}.</p>}
        {creds.emailDelivery === "blocked" && <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">This is a demo email address, so no email was sent. Share these details yourself.</p>}
        {creds.emailDelivery === "not_configured" && <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">Email delivery isn&apos;t set up yet, so the student was not emailed. Share these details yourself for now.</p>}
        <p className="text-xs text-muted-foreground">The student can change this password after signing in (Account &amp; security).</p>
        <DialogFooter>
          <Button variant="outline" onClick={() => { navigator.clipboard.writeText(text); toast.success("Login details copied"); }}>Copy details</Button>
          <Button onClick={onClose}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CustomInstalments({ rows, setRows }: { rows: { dueDate: string; amount: string }[]; setRows: (r: { dueDate: string; amount: string }[]) => void }) {
  return (
    <div className="rounded-md border p-3 text-sm">
      <div className="text-xs font-medium text-muted-foreground">Custom instalment schedule — amounts must add up to the total course fee</div>
      <div className="mt-3 flex flex-col gap-2">
        {rows.map((r, i) => (
          <div key={i} className="flex gap-2">
            <input type="date" aria-label={`Instalment ${i + 1} due date`} className="h-8 flex-1 rounded-md border bg-background px-2 text-sm" value={r.dueDate} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, dueDate: e.target.value } : x)))} />
            <input type="number" aria-label={`Instalment ${i + 1} amount`} placeholder="Amount ₹" className="h-8 w-32 rounded-md border bg-background px-2 text-sm" value={r.amount} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))} />
            <Button type="button" size="sm" variant="ghost" onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label="Remove instalment">×</Button>
          </div>
        ))}
        <Button type="button" size="sm" variant="outline" className="w-fit" onClick={() => setRows([...rows, { dueDate: "", amount: "" }])}><Plus /> Add instalment</Button>
      </div>
    </div>
  );
}

export function PaymentDialog({ slug, enrolments, trigger, defaultEnrolmentId, onDone }: { slug: string; enrolments: { value: string; label: string; outstanding: number }[]; trigger?: React.ReactNode; defaultEnrolmentId?: string; onDone?: () => void }) {
  const e = enrolments.find((x) => x.value === defaultEnrolmentId) ?? enrolments[0];
  return (
    <FormDialog
      title="Record payment"
      description="Offline payment (cash, UPI, bank transfer, card). A numbered receipt is generated."
      trigger={trigger ?? btn("Record payment")}
      initial={{ enrolmentId: e?.value, amount: e ? String(Math.max(0, e.outstanding) / 100 || "") : "", method: "UPI", paidAt: new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16), allowAdvance: true }}
      fields={[
        { name: "enrolmentId", label: "Enrolment", type: "select", required: true, options: enrolments.map((x) => ({ value: x.value, label: `${x.label} — due ₹${(x.outstanding / 100).toLocaleString("en-IN")}` })), span: 2 },
        { name: "amount", label: "Amount", type: "money", required: true },
        { name: "method", label: "Payment method", type: "select", required: true, options: [{ value: "CASH", label: "Cash" }, { value: "UPI", label: "UPI" }, { value: "BANK_TRANSFER", label: "Bank transfer" }, { value: "CARD", label: "Card" }, { value: "OTHER", label: "Other" }] },
        { name: "reference", label: "Transaction reference", when: (v) => v.method !== "CASH", placeholder: "UTR / UPI ref" },
        { name: "paidAt", label: "Payment date", type: "datetime" },
        { name: "notes", label: "Notes", type: "textarea" },
        { name: "allowAdvance", label: "Advance payments", type: "switch", placeholder: "Allow paying more than due (credit)" },
      ]}
      action={(v) => A.recordPaymentAction(slug, { ...v, paidAt: v.paidAt ? new Date(String(v.paidAt)).toISOString() : "" })}
      onDone={(d) => {
        const r = d as { paymentId?: string; receipt?: string } | undefined;
        if (r?.paymentId) toast.success(`Receipt ${r.receipt}`, { action: { label: "Open receipt", onClick: () => window.open(`/o/${slug}/fees/receipt/${r.paymentId}`, "_blank") } });
        onDone?.();
      }}
    />
  );
}

export function InviteStaffDialog({ slug, roles }: { slug: string; roles: Opt[] }) {
  const [link, setLink] = useState<string | null>(null);
  return (
    <>
      <FormDialog
        title="Invite staff member"
        description="They'll receive an email (and SMS if a phone is given) with a secure link to set up their login."
        trigger={btn("Invite staff")}
        initial={{ roleId: roles.find((r) => r.label === "Instructor")?.value ?? roles[0]?.value }}
        fields={[
          { name: "name", label: "Full name", required: true },
          { name: "email", label: "Email", type: "email", required: true },
          { name: "phone", label: "Phone", type: "tel" },
          { name: "title", label: "Job title", placeholder: "French Instructor" },
          { name: "roleId", label: "Role", type: "select", required: true, options: roles, span: 2 },
        ]}
        action={(v) => A.inviteStaffAction(slug, v)}
        onDone={(d) => setLink((d as { link: string }).link)}
      />
      {link && (
        <div className="fixed bottom-4 right-4 z-50 max-w-md rounded-lg border bg-card p-4 text-sm shadow-xl">
          <div className="font-medium">Invitation sent</div>
          <div className="mt-1 text-xs text-muted-foreground">You can also share this one-time link directly:</div>
          <div className="mt-2 flex gap-2">
            <input readOnly value={link} className="h-8 flex-1 rounded-md border bg-muted px-2 font-mono text-xs" />
            <Button size="sm" onClick={() => { navigator.clipboard.writeText(link); toast.success("Copied"); }}>Copy</Button>
            <Button size="sm" variant="ghost" onClick={() => setLink(null)}>×</Button>
          </div>
        </div>
      )}
    </>
  );
}

export function MemberDialog({ slug, memberId, initial, roles }: { slug: string; memberId: string; initial: Values; roles: Opt[] }) {
  return (
    <FormDialog
      title="Edit staff member"
      trigger={btn("Edit", true)}
      initial={initial}
      fields={[
        { name: "roleId", label: "Role", type: "select", required: true, options: roles },
        { name: "title", label: "Job title" },
        { name: "phone", label: "Phone", type: "tel" },
        { name: "calendarColor", label: "Calendar colour", type: "color" },
        { name: "bio", label: "Bio", type: "textarea" },
      ]}
      action={(v) => A.updateMemberAction(slug, memberId, v)}
    />
  );
}

export function RoleDialog({ slug, id, initial, trigger }: { slug: string; id?: string; initial?: Values; trigger?: React.ReactNode }) {
  const groups = Object.entries(PERMISSIONS).map(([k, p]) => ({ value: k, label: `${p.group}: ${p.label}` }));
  return (
    <FormDialog
      title={id ? "Edit role permissions" : "New custom role"}
      trigger={trigger ?? btn(id ? "Edit" : "New role", !!id, "outline")}
      wide
      initial={initial ?? { permissions: ["services.view"] }}
      fields={[
        { name: "name", label: "Role name", required: true },
        { name: "description", label: "Description" },
        { name: "permissions", label: "Permissions", type: "multi", options: groups, help: "Staff without “View all batches” only see the batches they are assigned to." },
      ]}
      action={(v) => A.upsertRoleAction(slug, id ?? null, v)}
    />
  );
}

export function FeePlanDialog({ slug, id, initial, trigger }: { slug: string; id?: string; initial?: Values; trigger?: React.ReactNode }) {
  return (
    <FormDialog
      title={id ? "Edit fee structure" : "New fee structure"}
      trigger={trigger ?? btn(id ? "Edit" : "New fee structure", !!id, "outline")}
      initial={initial ?? { type: "MONTHLY", instalmentCount: 3, registrationFee: "0", isActive: true }}
      fields={[
        { name: "name", label: "Name", required: true, span: 2 },
        { name: "type", label: "Type", type: "select", required: true, options: [{ value: "ONE_TIME", label: "One-time" }, { value: "MONTHLY", label: "Monthly" }, { value: "QUARTERLY", label: "Quarterly" }, { value: "CUSTOM", label: "Custom instalments" }] },
        { name: "instalmentCount", label: "Instalments", type: "number", min: 1, when: (v) => v.type !== "ONE_TIME" },
        { name: "registrationFee", label: "Registration fee", type: "money" },
        { name: "isActive", label: "Active", type: "switch" },
        { name: "description", label: "Description", type: "textarea" },
      ]}
      action={(v) => A.upsertFeePlanAction(slug, id ?? null, v)}
    />
  );
}

export function EventDialog({ slug, staff, canManageAll, memberId }: { slug: string; staff: Opt[]; canManageAll: boolean; memberId?: string }) {
  return (
    <FormDialog
      title={canManageAll ? "Add to calendar" : "Mark unavailable"}
      description="Holidays skip auto-generated classes. You can also cancel affected classes now (students are notified)."
      trigger={btn(canManageAll ? "Add event" : "Mark unavailable", false, "outline")}
      initial={{ type: canManageAll ? "HOLIDAY" : "STAFF_UNAVAILABLE", allDay: true, date: new Date().toISOString().slice(0, 10), memberId: canManageAll ? "" : memberId, cancelClasses: false }}
      fields={[
        ...(canManageAll ? [{ name: "type", label: "Type", type: "select" as const, required: true, options: [{ value: "HOLIDAY", label: "Holiday" }, { value: "EVENT", label: "Organisation event" }, { value: "STAFF_UNAVAILABLE", label: "Staff unavailable" }] }] : []),
        { name: "title", label: "Title", required: true },
        { name: "memberId", label: "Staff member", type: "select", options: staff, when: (v) => canManageAll && v.type === "STAFF_UNAVAILABLE" },
        { name: "date", label: "Date", type: "date", required: true },
        { name: "endDate", label: "Until (multi-day)", type: "date" },
        { name: "allDay", label: "All day", type: "switch" },
        { name: "startTime", label: "From", type: "time", when: (v) => !v.allDay },
        { name: "endTime", label: "To", type: "time", when: (v) => !v.allDay },
        { name: "cancelClasses", label: "Affected classes", type: "switch", placeholder: "Cancel classes in this period & notify", when: (v) => v.type !== "EVENT" },
        { name: "description", label: "Notes", type: "textarea" },
      ]}
      action={(v) => A.createEventAction(slug, v)}
    />
  );
}
