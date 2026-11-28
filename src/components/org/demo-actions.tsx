"use client";
import { useEffect, useState } from "react";
import { MoreHorizontal } from "lucide-react";
import { formatInTimeZone } from "date-fns-tz";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { FormDialog } from "@/components/app/form";
import { useAction } from "@/components/app/use-action";
import { confirmDemoAction, demoOutcomeAction, demoSlotsAction, rescheduleDemoAction, staffBookDemoAction } from "@/server/actions/org";
import { EnrolDialog, type BatchOpt } from "./dialogs";

export function DemoActions({ slug, d, tz, staff, batchOpts, canConvert }: { slug: string; d: { id: string; status: string; batchId: string; started: boolean; converted: boolean; name: string }; tz: string; staff: { value: string; label: string }[]; batchOpts: BatchOpt[]; canConvert: boolean }) {
  const [res, setRes] = useState(false);
  const [cancel, setCancel] = useState(false);
  const [convert, setConvert] = useState(false);
  const [slots, setSlots] = useState<{ value: string; label: string }[]>([]);
  const confirm = useAction(confirmDemoAction);
  const outcome = useAction(demoOutcomeAction);
  const active = ["PENDING", "CONFIRMED", "RESCHEDULED"].includes(d.status);
  useEffect(() => {
    if (res) demoSlotsAction(slug, d.batchId).then((r) => r.ok && setSlots((r.data ?? []).map((s) => ({ value: s.sessionId, label: `${formatInTimeZone(new Date(s.startsAt), tz, "EEE d MMM, h:mm a")} (${s.seatsLeft} seat${s.seatsLeft > 1 ? "s" : ""})` }))));
  }, [res, slug, d.batchId, tz]);
  return (
    <>
      <div className="flex items-center justify-end gap-1">
        {d.status === "PENDING" && <Button size="sm" variant="outline" loading={confirm.pending} onClick={() => confirm.exec(slug, d.id)}>Confirm</Button>}
        {d.status === "COMPLETED" && !d.converted && canConvert && <Button size="sm" onClick={() => setConvert(true)}>Enrol</Button>}
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button size="icon" variant="ghost" className="size-8"><MoreHorizontal /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            {active && <DropdownMenuItem onSelect={() => setRes(true)}>Reschedule</DropdownMenuItem>}
            {active && d.started && <DropdownMenuItem onSelect={() => outcome.exec(slug, d.id, "COMPLETED")}>Mark attended</DropdownMenuItem>}
            {active && d.started && <DropdownMenuItem onSelect={() => outcome.exec(slug, d.id, "NO_SHOW")}>Mark no-show</DropdownMenuItem>}
            {!d.converted && canConvert && d.status !== "CANCELLED" && d.status !== "NO_SHOW" && <><DropdownMenuSeparator /><DropdownMenuItem onSelect={() => setConvert(true)}>Convert to enrolment</DropdownMenuItem></>}
            {active && <><DropdownMenuSeparator /><DropdownMenuItem destructive onSelect={() => setCancel(true)}>Cancel demo</DropdownMenuItem></>}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <FormDialog open={res} onOpenChange={setRes} title="Reschedule demo" description="Move to another class of this batch, or a custom 1:1 slot (staff availability is checked)."
        initial={{ mode: "session", date: new Date().toISOString().slice(0, 10), startTime: "17:00", endTime: "17:30" }}
        fields={[
          { name: "mode", label: "Type", type: "select", required: true, options: [{ value: "session", label: "Sit in on another class" }, { value: "custom", label: "Custom time (1:1)" }], span: 2 },
          { name: "sessionId", label: "Class", type: "select", options: slots, required: true, when: (v) => v.mode === "session", span: 2 },
          { name: "date", label: "Date", type: "date", when: (v) => v.mode === "custom" },
          { name: "staffId", label: "Staff", type: "select", options: staff, when: (v) => v.mode === "custom", placeholder: "Currently assigned" },
          { name: "startTime", label: "From", type: "time", when: (v) => v.mode === "custom" },
          { name: "endTime", label: "To", type: "time", when: (v) => v.mode === "custom" },
        ]}
        action={(v) => rescheduleDemoAction(slug, d.id, v)} />
      <FormDialog open={cancel} onOpenChange={setCancel} title="Cancel demo" submitLabel="Cancel demo" initial={{ reason: "" }} fields={[{ name: "reason", label: "Reason (sent to the visitor)", span: 2 }]} action={(v) => demoOutcomeAction(slug, d.id, "CANCELLED", { reason: String(v.reason ?? "") })} />
      <EnrolDialog open={convert} onOpenChange={setConvert} slug={slug} demoId={d.id} title={`Enrol ${d.name}`} batches={[...batchOpts].sort((a) => (a.value === d.batchId ? -1 : 1))} />
    </>
  );
}

export function StaffBookDemo({ slug, batches, tz }: { slug: string; batches: { value: string; label: string }[]; tz: string }) {
  const [batchId, setBatchId] = useState(batches[0]?.value ?? "");
  const [slots, setSlots] = useState<{ value: string; label: string }[]>([]);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (open && batchId) demoSlotsAction(slug, batchId).then((r) => r.ok && setSlots((r.data ?? []).map((s) => ({ value: s.sessionId, label: `${formatInTimeZone(new Date(s.startsAt), tz, "EEE d MMM, h:mm a")} (${s.seatsLeft} left)` }))));
  }, [open, batchId, slug, tz]);
  return (
    <FormDialog open={open} onOpenChange={setOpen} title="Book a demo" description="For walk-ins and phone enquiries. Booked as confirmed." trigger={<Button size="sm">Book demo</Button>}
      initial={{ batchId }}
      fields={[
        { name: "batchId", label: "Batch", type: "select", options: batches, required: true, span: 2 },
        { name: "sessionId", label: "Class to attend", type: "select", options: slots, required: true, span: 2, help: slots.length ? undefined : "Choose a batch to load available classes" },
        { name: "studentName", label: "Student name", required: true },
        { name: "guardianName", label: "Parent / guardian" },
        { name: "phone", label: "Phone", type: "tel", required: true },
        { name: "email", label: "Email", type: "email" },
        { name: "message", label: "Notes", type: "textarea" },
      ]}
      action={(v) => { if (v.batchId !== batchId) { setBatchId(String(v.batchId)); return Promise.resolve({ ok: false as const, error: "Batch changed — pick a class from the refreshed list." }); } return staffBookDemoAction(slug, v); }} />
  );
}
