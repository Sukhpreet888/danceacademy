"use client";
import { useState } from "react";
import Link from "next/link";
import { MoreHorizontal, Eye, CalendarX2, CalendarClock, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { FormDialog } from "@/components/app/form";
import { cancelSessionAction, rescheduleSessionAction } from "@/server/actions/org";

export interface SessionLite { id: string; status: string; title: string; when: string; date: string; startTime: string; endTime: string; ended: boolean }

export function SessionActions({ slug, s, canManage, trigger, inline }: { slug: string; s: SessionLite; canManage: boolean; trigger?: React.ReactNode; inline?: boolean }) {
  const [cancelOpen, setCancelOpen] = useState(false);
  const [resOpen, setResOpen] = useState(false);
  const live = s.status === "SCHEDULED" && !s.ended;
  return (
    <>
      {inline && canManage && live && (
        <div className="hidden items-center gap-1 sm:flex">
          <Button size="sm" variant="outline" className="h-7 border-red-200 text-red-700 hover:bg-red-50 hover:text-red-800 dark:border-red-500/30 dark:text-red-300 dark:hover:bg-red-500/10" onClick={() => setCancelOpen(true)}><CalendarX2 /> Cancel</Button>
          <Button size="sm" variant="outline" className="h-7" onClick={() => setResOpen(true)}><CalendarClock /> Reschedule</Button>
        </div>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>{trigger ?? <Button variant="ghost" size="icon" className="size-8" aria-label="Class actions"><MoreHorizontal /></Button>}</DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuItem asChild><Link href={`/o/${slug}/attendance/${s.id}`}><Eye /> View class</Link></DropdownMenuItem>
          {s.status === "SCHEDULED" && s.ended && <DropdownMenuItem asChild><Link href={`/o/${slug}/attendance/${s.id}`}><CheckCircle2 /> Mark attendance</Link></DropdownMenuItem>}
          {canManage && live && <DropdownMenuItem destructive onSelect={() => setCancelOpen(true)}><CalendarX2 /> Cancel this class</DropdownMenuItem>}
          {canManage && (live || s.status === "CANCELLED") && <DropdownMenuItem onSelect={() => setResOpen(true)}><CalendarClock /> {s.status === "CANCELLED" ? "Schedule replacement" : "Reschedule this class"}</DropdownMenuItem>}
        </DropdownMenuContent>
      </DropdownMenu>
      <CancelDialog slug={slug} s={s} open={cancelOpen} onOpenChange={setCancelOpen} />
      <RescheduleDialog slug={slug} s={s} open={resOpen} onOpenChange={setResOpen} />
    </>
  );
}

export function CancelDialog({ slug, s, open, onOpenChange }: { slug: string; s: SessionLite; open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Cancel this class"
      description={`${s.title} · ${s.when}. Only this class is cancelled — the batch and its recurring schedule stay unchanged.`}
      submitLabel="Cancel class & notify"
      initial={{ reason: "", message: "", replacementPlanned: true }}
      fields={[
        { name: "reason", label: "Cancellation reason", required: true, placeholder: "e.g. Instructor unavailable", span: 2 },
        { name: "message", label: "Optional message to students", type: "textarea" },
        { name: "replacementPlanned", label: "Replacement class", type: "switch", placeholder: "A replacement class will be scheduled" },
      ]}
      action={(v) => cancelSessionAction(slug, s.id, v)}
    >
      <div className="rounded-md border border-amber-300/60 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
        All enrolled students, guardians (where available) and assigned staff will be notified on your enabled channels. Pending reminders for this class are withdrawn.
      </div>
    </FormDialog>
  );
}

export function RescheduleDialog({ slug, s, open, onOpenChange }: { slug: string; s: SessionLite; open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={s.status === "CANCELLED" ? "Schedule replacement class" : "Reschedule this class"}
      description={`${s.title} · originally ${s.when}. The original record is kept for the audit trail.`}
      submitLabel="Reschedule & notify"
      initial={{ date: s.date, startTime: s.startTime, endTime: s.endTime, reason: "" }}
      fields={[
        { name: "date", label: "New date", type: "date", required: true, span: 2 },
        { name: "startTime", label: "Start time", type: "time", required: true },
        { name: "endTime", label: "End time", type: "time", required: true },
        { name: "reason", label: "Reason (shared with students)", span: 2 },
      ]}
      action={(v) => rescheduleSessionAction(slug, s.id, v)}
    />
  );
}
