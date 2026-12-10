"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { MessageSquareReply, Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ActionButton, FormDialog, type Field } from "@/components/app/form";
import { createRequestAction, respondToRequestAction, setRequestStatusAction, updateRequestAction } from "@/server/actions/market";

const requestFields: Field[] = [
  { name: "title", label: "What are you looking for?", required: true, span: 2, placeholder: "Kathak teacher for my 8-year-old daughter" },
  { name: "subject", label: "Subject", placeholder: "Kathak" },
  { name: "mode", label: "Online or in person?", type: "select", options: [{ value: "EITHER", label: "Either is fine" }, { value: "ONLINE", label: "Online" }, { value: "IN_PERSON", label: "In person" }] },
  { name: "location", label: "Area / city", placeholder: "Koregaon Park, Pune", when: (v) => v.mode !== "ONLINE" },
  { name: "schedule", label: "Preferred days & times", placeholder: "Weekday evenings after 6 pm" },
  { name: "budget", label: "Budget (optional)", placeholder: "Up to ₹2,000 a month" },
  { name: "details", label: "Details", type: "textarea", required: true, span: 2, placeholder: "Level, age group, goals, anything a teacher should know…", help: "Teachers see your first name and last initial — never your email or phone. Teachers reply by suggesting one of their classes." },
];

type Req = { id: string; title: string; subject: string | null; details: string; mode: string | null; location: string | null; schedule: string | null; budget: string | null };
const initialOf = (r?: Req) => r
  ? { title: r.title, subject: r.subject ?? "", details: r.details, mode: r.mode ?? "EITHER", location: r.location ?? "", schedule: r.schedule ?? "", budget: r.budget ?? "" }
  : { mode: "EITHER" };

export function RequestEditor({ request, autoOpen }: { request?: Req; autoOpen?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(!!autoOpen);
  return (
    <FormDialog
      wide open={open}
      onOpenChange={(o) => { setOpen(o); if (!o && autoOpen) router.replace("/learn/requests", { scroll: false }); }}
      title={request ? "Edit requirement" : "Post a requirement"}
      description={request ? undefined : "Describe the teacher or class you need. Teachers on Nexora Tutors see it and reply with a class that fits."}
      trigger={request ? <Button variant="ghost" size="sm"><Pencil className="size-3.5" /> Edit</Button> : <Button><Plus className="size-4" /> Post a requirement</Button>}
      fields={requestFields}
      initial={initialOf(request)}
      action={(v) => request ? updateRequestAction(request.id, v) : createRequestAction(v)}
      submitLabel={request ? "Save" : "Post"}
    />
  );
}

export function RequestStatusButton({ id, status }: { id: string; status: string }) {
  return status === "OPEN"
    ? <ActionButton size="sm" variant="ghost" action={() => setRequestStatusAction(id, "CLOSED")} confirm="Close this requirement? Teachers will no longer see it. You can reopen it later.">Close</ActionButton>
    : <ActionButton size="sm" variant="outline" action={() => setRequestStatusAction(id, "OPEN")}>Reopen</ActionButton>;
}

/** Teacher: reply to a student's requirement by suggesting one of their published classes. */
export function RespondButton({ requestId, posts, mine }: { requestId: string; posts: { id: string; title: string }[]; mine: { postId: string; message: string } | null }) {
  if (!posts.length) return <span className="text-xs text-muted-foreground">Publish a class to reply</span>;
  return (
    <FormDialog
      title={mine ? "Update your reply" : "Reply with a class"}
      description="The student is notified and sees your message with a link to the class, where they can ask questions or join."
      trigger={<Button size="sm" variant={mine ? "outline" : "default"}><MessageSquareReply className="size-4" /> {mine ? "Edit reply" : "Reply"}</Button>}
      fields={[
        { name: "postId", label: "Suggest your class", type: "select", required: true, options: posts.map((p) => ({ value: p.id, label: p.title })) },
        { name: "message", label: "Message", type: "textarea", required: true, placeholder: "Hi! My beginner batch fits what you're looking for — weekday evenings, online…" },
      ]}
      initial={mine ?? { postId: posts[0]!.id }}
      action={(v) => respondToRequestAction(requestId, v)}
      submitLabel="Send"
    />
  );
}
