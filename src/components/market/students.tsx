"use client";
import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { formatMoney } from "@/lib/utils";
import { ConfirmFeeButtons } from "./payments";
import { classRosterAction, enrollStudentAction, removeStudentAction } from "@/server/actions/market";

type Roster = {
  title: string;
  hasQr: boolean;
  students: { id: string; name: string; status: string; joinedAt: string; price: number; paidVia: string | null; proofUrl: string | null; addedFree: boolean }[];
  candidates: { userId: string; name: string; hint: string; from: string | null }[];
};
const TONE: Record<string, "amber" | "green" | "blue"> = { DUE: "amber", PAID: "green", WAIVED: "blue" };
const LABEL: Record<string, string> = { DUE: "Fee due", PAID: "Paid", WAIVED: "Waived" };

/** Teacher: see who is in a class, add students (free) from the dropdown or by email, remove unpaid or free ones. */
export function StudentsButton({ postId, size = "sm", variant = "ghost" }: { postId: string; size?: "sm" | "default"; variant?: "ghost" | "outline" }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [roster, setRoster] = useState<Roster | null>(null);
  const [email, setEmail] = useState("");
  const [picked, setPicked] = useState("");
  const [byEmail, setByEmail] = useState(false);
  const [filter, setFilter] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const q = filter.trim().toLowerCase();
  const shown = (roster?.candidates ?? []).filter((c) => !q || c.name.toLowerCase().includes(q)).slice(0, 500);

  const load = useCallback(async () => {
    const r = await classRosterAction(postId);
    if (r.ok && r.data) { setRoster(r.data); setPicked(""); if (!r.data.candidates.length) setByEmail(true); }
    else if (!r.ok) toast.error(r.error);
  }, [postId]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (byEmail ? !email.trim() : !picked) return;
    setBusy("add"); setError(null);
    const r = await enrollStudentAction(postId, byEmail ? { email } : { userId: picked });
    if (r.ok) { toast.success(`${r.data?.name ?? "Student"} added free — they'll see this class's sessions in their calendar`); setEmail(""); await load(); router.refresh(); }
    else setError(r.fieldErrors?.email && !r.error.includes("Share") ? r.fieldErrors.email : r.error);
    setBusy(null);
  }

  async function remove(id: string, name: string) {
    if (!confirm(`Remove ${name} from this class? Any unpaid class fee is cancelled and they lose access to its sessions.`)) return;
    setBusy(id);
    const r = await removeStudentAction(id);
    if (r.ok) { toast.success(r.message ?? "Removed"); await load(); router.refresh(); } else toast.error(r.error);
    setBusy(null);
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (o) { setByEmail(false); setFilter(""); void load(); } else { setError(null); setEmail(""); setPicked(""); } }}>
      <DialogTrigger asChild><Button variant={variant} size={size}><Users className="size-3.5" /> Students</Button></DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Students{roster ? ` · ${roster.title}` : ""}</DialogTitle>
          <DialogDescription>Everyone here sees this class&apos;s live sessions in their calendar and can join them. Students you add here join free: no class fee.</DialogDescription>
        </DialogHeader>
        <form onSubmit={add} className="flex flex-col gap-1.5">
          <label htmlFor={`enrol-${postId}`} className="text-sm font-medium">Add a student</label>
          {!byEmail && roster && roster.candidates.length > 12 && (
            <Input value={filter} onChange={(e) => { setFilter(e.target.value); setPicked(""); }} placeholder="Type to filter by name…" aria-label="Filter students" />
          )}
          <div className="flex gap-2">
            {byEmail ? (
              <Input id={`enrol-${postId}`} type="email" value={email} onChange={(e) => { setEmail(e.target.value); setError(null); }} placeholder="Their Nexora Tutors account email" autoComplete="off" />
            ) : (
              <NativeSelect id={`enrol-${postId}`} value={picked} onChange={(e) => { setPicked(e.target.value); setError(null); }} disabled={!roster}>
                <option value="">{roster ? `Choose a student (${shown.length}${filter ? ` of ${roster.candidates.length}` : ""})` : "Loading students…"}</option>
                {shown.some((c) => c.from) && (
                  <optgroup label="Your students">
                    {shown.filter((c) => c.from).map((c) => <option key={c.userId} value={c.userId}>{c.name} · {c.hint} — {c.from}</option>)}
                  </optgroup>
                )}
                <optgroup label={shown.some((c) => c.from) ? "Everyone else on Nexora Tutors" : "Students on Nexora Tutors"}>
                  {shown.filter((c) => !c.from).map((c) => <option key={c.userId} value={c.userId}>{c.name} · {c.hint}</option>)}
                </optgroup>
              </NativeSelect>
            )}
            <Button type="submit" loading={busy === "add"} disabled={byEmail ? !email.trim() : !picked}><UserPlus className="size-4" /> Add</Button>
          </div>
          {error && <p className="text-xs text-red-600">{error}</p>}
          <p className="text-xs text-muted-foreground">
            {byEmail
              ? <>New student? They need a free Nexora Tutors account first (they can sign up from your class page).{roster && roster.candidates.length > 0 && <> <button type="button" className="text-primary hover:underline" onClick={() => { setByEmail(false); setError(null); }}>Choose from your students</button></>}</>
              : <>All students on Nexora Tutors. Not listed? <button type="button" className="text-primary hover:underline" onClick={() => { setByEmail(true); setError(null); }}>Add by email</button></>}
          </p>
        </form>
        <div className="flex flex-col gap-1">
          <div className="text-sm font-medium">{roster ? `${roster.students.length} student${roster.students.length === 1 ? "" : "s"}` : "Loading…"}</div>
          {roster && roster.students.length === 0 && <p className="rounded-lg border border-dashed px-3 py-4 text-center text-sm text-muted-foreground">No students yet.</p>}
          <ul className="divide-y rounded-lg border">
            {roster && roster.students.map((s) => (
              <li key={s.id} className="flex flex-col gap-1.5 px-3 py-2 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate">{s.name}</span>
                  <span className="flex items-center gap-1">
                    <Badge tone={s.proofUrl ? "blue" : TONE[s.status] ?? "gray"}>{s.proofUrl ? "Screenshot sent" : s.status === "PAID" && s.paidVia === "TEACHER" ? "Paid to you" : s.addedFree ? "Added free" : LABEL[s.status] ?? s.status}</Badge>
                    {(s.status === "DUE" || s.addedFree) && (
                      <Button variant="ghost" size="icon" className="size-7" aria-label={`Remove ${s.name}`} loading={busy === s.id} onClick={() => void remove(s.id, s.name)}>
                        <Trash2 className="size-3.5" />
                      </Button>
                    )}
                  </span>
                </div>
                {s.status === "DUE" && (roster.hasQr || s.proofUrl) && <ConfirmFeeButtons id={s.id} name={s.name} amountLabel={formatMoney(s.price)} proofUrl={s.proofUrl} onDone={() => { void load(); router.refresh(); }} />}
              </li>
            ))}
          </ul>
        </div>
      </DialogContent>
    </Dialog>
  );
}
