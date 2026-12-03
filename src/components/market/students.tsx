"use client";
import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { classRosterAction, enrollStudentAction, removeStudentAction } from "@/server/actions/market";

type Roster = { title: string; students: { id: string; name: string; status: string; joinedAt: string }[] };
const TONE: Record<string, "amber" | "green" | "blue"> = { DUE: "amber", PAID: "green", WAIVED: "blue" };
const LABEL: Record<string, string> = { DUE: "Fee due", PAID: "Paid", WAIVED: "Waived" };

/** Teacher: see who is in a class, add students by their account email, remove unpaid ones. */
export function StudentsButton({ postId, size = "sm", variant = "ghost" }: { postId: string; size?: "sm" | "default"; variant?: "ghost" | "outline" }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [roster, setRoster] = useState<Roster | null>(null);
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await classRosterAction(postId);
    if (r.ok && r.data) setRoster(r.data); else if (!r.ok) toast.error(r.error);
  }, [postId]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim()) return;
    setBusy("add"); setError(null);
    const r = await enrollStudentAction(postId, { email });
    if (r.ok) { toast.success(`${r.data?.name ?? "Student"} added — they'll see this class's sessions in their calendar`); setEmail(""); await load(); router.refresh(); }
    else setError(r.fieldErrors?.email && !r.error.includes("Share") ? r.fieldErrors.email : r.error);
    setBusy(null);
  }

  async function remove(id: string, name: string) {
    if (!confirm(`Remove ${name} from this class? Their unpaid class fee is cancelled and they lose access to its sessions.`)) return;
    setBusy(id);
    const r = await removeStudentAction(id);
    if (r.ok) { toast.success(r.message ?? "Removed"); await load(); router.refresh(); } else toast.error(r.error);
    setBusy(null);
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (o) void load(); else { setError(null); setEmail(""); } }}>
      <DialogTrigger asChild><Button variant={variant} size={size}><Users className="size-3.5" /> Students</Button></DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Students{roster ? ` · ${roster.title}` : ""}</DialogTitle>
          <DialogDescription>Everyone here sees this class&apos;s live sessions in their calendar and can join them. Adding a student records the usual class fee as due.</DialogDescription>
        </DialogHeader>
        <form onSubmit={add} className="flex flex-col gap-1.5">
          <label htmlFor={`enrol-${postId}`} className="text-sm font-medium">Add a student</label>
          <div className="flex gap-2">
            <Input id={`enrol-${postId}`} type="email" value={email} onChange={(e) => { setEmail(e.target.value); setError(null); }} placeholder="Their Batchwise account email" autoComplete="off" />
            <Button type="submit" loading={busy === "add"} disabled={!email.trim()}><UserPlus className="size-4" /> Add</Button>
          </div>
          {error ? <p className="text-xs text-red-600">{error}</p> : <p className="text-xs text-muted-foreground">They need a free student account first. New students can sign up from your class page.</p>}
        </form>
        <div className="flex flex-col gap-1">
          <div className="text-sm font-medium">{roster ? `${roster.students.length} student${roster.students.length === 1 ? "" : "s"}` : "Loading…"}</div>
          {roster && roster.students.length === 0 && <p className="rounded-lg border border-dashed px-3 py-4 text-center text-sm text-muted-foreground">No students yet.</p>}
          <ul className="divide-y rounded-lg border">
            {roster?.students.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                <span className="truncate">{s.name}</span>
                <span className="flex items-center gap-1">
                  <Badge tone={TONE[s.status] ?? "gray"}>{LABEL[s.status] ?? s.status}</Badge>
                  {s.status === "DUE" && (
                    <Button variant="ghost" size="icon" className="size-7" aria-label={`Remove ${s.name}`} loading={busy === s.id} onClick={() => void remove(s.id, s.name)}>
                      <Trash2 className="size-3.5" />
                    </Button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </DialogContent>
    </Dialog>
  );
}
