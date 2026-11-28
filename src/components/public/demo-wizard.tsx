"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CalendarDays, Check, ChevronLeft, MapPin, User, Wifi } from "lucide-react";
import { formatInTimeZone } from "date-fns-tz";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn, fmtDays, fmtHHmm, formatMoney, humanize } from "@/lib/utils";
import { publicBookAction, publicSlotsAction } from "@/server/actions/public";

interface B { id: string; name: string; deliveryMode: string; location: string | null; seatsLeft: number; fee: number; instructor: string | null; schedules: { daysOfWeek: number[]; startTime: string; endTime: string }[] }
interface S { id: string; name: string; description: string | null; category: string | null; imageUrl: string | null; batches: B[] }
type Slot = { sessionId: string; startsAt: string; endsAt: string; seatsLeft: number };

const STEPS = ["Course", "Batch", "Date & time", "Your details"];

export function DemoWizard({ slug, tz, services, initialService, initialBatch }: { slug: string; tz: string; services: S[]; initialService?: string; initialBatch?: string }) {
  const [serviceId, setServiceId] = useState(initialService && services.some((s) => s.id === initialService) ? initialService : "");
  const service = services.find((s) => s.id === serviceId);
  const [batchId, setBatchId] = useState(initialBatch && service?.batches.some((b) => b.id === initialBatch) ? initialBatch : "");
  const batch = service?.batches.find((b) => b.id === batchId);
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [sessionId, setSessionId] = useState("");
  const [form, setForm] = useState({ studentName: "", guardianName: "", phone: "", email: "", message: "", website: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ reference: string; when: string } | null>(null);
  const step = !service ? 0 : !batch ? 1 : !sessionId ? 2 : 3;

  useEffect(() => {
    setSlots(null); setSessionId("");
    if (batchId) publicSlotsAction(slug, batchId).then((r) => setSlots(r.ok ? r.data ?? [] : []));
  }, [batchId, slug]);

  const grouped = useMemo(() => {
    const m = new Map<string, Slot[]>();
    for (const s of slots ?? []) {
      const k = formatInTimeZone(new Date(s.startsAt), tz, "yyyy-MM-dd");
      m.set(k, [...(m.get(k) ?? []), s]);
    }
    return [...m.entries()];
  }, [slots, tz]);
  const slot = slots?.find((s) => s.sessionId === sessionId);

  if (done) return (
    <div className="mt-8 rounded-xl border bg-card p-8 text-center shadow-card">
      <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15"><Check className="size-6" /></div>
      <h2 className="mt-4 text-xl font-semibold">You&apos;re booked in!</h2>
      <p className="mt-2 text-sm text-muted-foreground">Your demo for <b>{service?.name}</b> ({batch?.name}) is requested for <b>{done.when}</b>.</p>
      <p className="mt-1 text-sm text-muted-foreground">Booking reference <span className="font-mono font-semibold text-foreground">{done.reference}</span>. We&apos;ve sent a confirmation and will contact you shortly.</p>
      <Button asChild variant="outline" className="mt-6"><Link href={`/organisation/${slug}`}>Back to {""}organisation page</Link></Button>
    </div>
  );

  return (
    <div className="mt-6">
      <ol className="mb-6 grid grid-cols-4 gap-2">
        {STEPS.map((s, i) => (
          <li key={s} className="flex flex-col gap-1.5">
            <div className={cn("h-1 rounded-full", i <= step ? "bg-primary" : "bg-border")} />
            <span className={cn("text-[11px] font-medium sm:text-xs", i === step ? "text-foreground" : "text-muted-foreground")}>{i + 1}. {s}</span>
          </li>
        ))}
      </ol>

      {step > 0 && (
        <button className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground" onClick={() => { if (step === 1) setServiceId(""); else if (step === 2) setBatchId(""); else setSessionId(""); }}>
          <ChevronLeft className="size-4" /> Back
        </button>
      )}

      {step === 0 && (
        <div className="grid gap-3 sm:grid-cols-2">
          {services.length === 0 && <div className="rounded-xl border bg-card p-6 text-sm text-muted-foreground sm:col-span-2">No demo classes are open right now. Please check back soon.</div>}
          {services.map((s) => (
            <button key={s.id} onClick={() => { setServiceId(s.id); setBatchId(s.batches.length === 1 ? s.batches[0]!.id : ""); }} className="overflow-hidden rounded-xl border bg-card text-left shadow-card transition hover:border-primary hover:shadow-md">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {s.imageUrl && <img src={s.imageUrl} alt="" className="h-28 w-full object-cover" />}
              <div className="p-4">
                <div className="font-semibold">{s.name}</div>
                {s.description && <div className="mt-1 line-clamp-2 text-xs text-muted-foreground">{s.description}</div>}
                <div className="mt-2 text-xs text-primary">{s.batches.length} batch{s.batches.length > 1 ? "es" : ""} with demo seats</div>
              </div>
            </button>
          ))}
        </div>
      )}

      {step === 1 && service && (
        <div className="flex flex-col gap-3">
          <h2 className="font-semibold">{service.name} — choose a batch</h2>
          {service.batches.map((b) => (
            <button key={b.id} onClick={() => setBatchId(b.id)} className="rounded-xl border bg-card p-4 text-left shadow-card transition hover:border-primary">
              <div className="flex items-center justify-between gap-3">
                <span className="font-medium">{b.name}</span>
                <span className="text-sm font-semibold">{formatMoney(b.fee)}</span>
              </div>
              <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                {b.schedules.map((x, i) => <span key={i} className="flex items-center gap-1"><CalendarDays className="size-3.5" />{fmtDays(x.daysOfWeek)} · {fmtHHmm(x.startTime)}–{fmtHHmm(x.endTime)}</span>)}
                <span className="flex items-center gap-1">{b.deliveryMode === "ONLINE" ? <Wifi className="size-3.5" /> : <MapPin className="size-3.5" />}{b.deliveryMode === "ONLINE" ? "Online" : b.location ?? humanize(b.deliveryMode)}</span>
                {b.instructor && <span className="flex items-center gap-1"><User className="size-3.5" />{b.instructor}</span>}
              </div>
            </button>
          ))}
        </div>
      )}

      {step === 2 && batch && (
        <div className="rounded-xl border bg-card p-5 shadow-card">
          <h2 className="font-semibold">Pick a class to attend — {batch.name}</h2>
          <p className="text-xs text-muted-foreground">Times shown in the organisation&apos;s local time.</p>
          {slots === null && <div className="mt-6 grid gap-2">{[0, 1, 2].map((i) => <div key={i} className="h-12 animate-pulse rounded-md bg-muted" />)}</div>}
          {slots?.length === 0 && <div className="mt-6 text-sm text-muted-foreground">No demo slots available in the next two weeks for this batch. Please try another batch.</div>}
          <div className="mt-4 flex flex-col gap-4">
            {grouped.map(([day, list]) => (
              <div key={day}>
                <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{formatInTimeZone(new Date(list[0]!.startsAt), tz, "EEEE, d MMMM")}</div>
                <div className="flex flex-wrap gap-2">
                  {list.map((s) => (
                    <button key={s.sessionId} onClick={() => setSessionId(s.sessionId)} className="rounded-lg border px-3 py-2 text-sm font-medium transition hover:border-primary hover:bg-primary/5">
                      {formatInTimeZone(new Date(s.startsAt), tz, "h:mm a")} – {formatInTimeZone(new Date(s.endsAt), tz, "h:mm a")}
                      <span className="ml-2 text-[11px] font-normal text-muted-foreground">{s.seatsLeft} seat{s.seatsLeft > 1 ? "s" : ""}</span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {step === 3 && batch && slot && (
        <form
          className="rounded-xl border bg-card p-5 shadow-card"
          onSubmit={async (e) => {
            e.preventDefault(); setBusy(true); setError(null);
            const r = await publicBookAction(slug, { ...form, batchId, sessionId });
            setBusy(false);
            if (r.ok) setDone(r.data!);
            else { setErrors(r.fieldErrors ?? {}); setError(r.error); if (/slot|filled/.test(r.error)) { setSessionId(""); publicSlotsAction(slug, batchId).then((x) => setSlots(x.ok ? x.data ?? [] : [])); } }
          }}
        >
          <div className="mb-5 rounded-lg bg-muted/60 p-3 text-sm">
            <b>{service?.name}</b> · {batch.name}<br />
            <span className="text-muted-foreground">{formatInTimeZone(new Date(slot.startsAt), tz, "EEEE, d MMMM 'at' h:mm a")}</span>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5"><Label>Student name *</Label><Input required value={form.studentName} onChange={(e) => setForm({ ...form, studentName: e.target.value })} />{errors.studentName && <p className="text-xs text-destructive">{errors.studentName}</p>}</div>
            <div className="flex flex-col gap-1.5"><Label>Parent / guardian (if under 18)</Label><Input value={form.guardianName} onChange={(e) => setForm({ ...form, guardianName: e.target.value })} /></div>
            <div className="flex flex-col gap-1.5"><Label>Phone *</Label><Input required type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+91 98xxxxxxxx" />{errors.phone && <p className="text-xs text-destructive">{errors.phone}</p>}</div>
            <div className="flex flex-col gap-1.5"><Label>Email</Label><Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />{errors.email && <p className="text-xs text-destructive">{errors.email}</p>}</div>
            <div className="flex flex-col gap-1.5 sm:col-span-2"><Label>Anything we should know?</Label><Textarea rows={3} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} /></div>
            <input tabIndex={-1} autoComplete="off" className="hidden" value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} aria-hidden />
          </div>
          {error && <div className="mt-4 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">{error}</div>}
          <p className="mt-4 text-xs text-muted-foreground">We use your details only to arrange this demo. You can opt out of reminders at any time.</p>
          <Button type="submit" loading={busy} className="mt-4 w-full sm:w-auto">Request demo</Button>
        </form>
      )}
    </div>
  );
}
