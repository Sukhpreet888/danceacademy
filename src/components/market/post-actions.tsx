"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { MessageCircleQuestion, Plus, Pencil } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { FormDialog, ActionButton, type Field } from "@/components/app/form";
import { useAction } from "@/components/app/use-action";
import { faqToText, readFaqs } from "@/lib/faq";
import { readTimetable, timetableDefaults, timetableFields } from "./timetable";
import { becomeTeacherAction, setBillingIntervalAction, joinPostAction, openChatAction, setPostStatusAction, upsertPostAction } from "@/server/actions/market";

export function AskButton({ postId, signedIn, chatHref, variant = "outline" }: { postId: string; signedIn: boolean; chatHref?: string | null; variant?: "outline" | "default" }) {
  const router = useRouter();
  const { exec, pending } = useAction(openChatAction, { quiet: true, refresh: false, onSuccess: (d) => d && router.push(`/learn/chats/${d.chatId}`) });
  if (chatHref) return <Button variant={variant} onClick={() => router.push(chatHref)}><MessageCircleQuestion className="size-4" /> Continue chat</Button>;
  return (
    <Button variant={variant} loading={pending} onClick={() => signedIn ? exec(postId) : router.push(`/signup/student?next=/classes/${postId}`)}>
      <MessageCircleQuestion className="size-4" /> Ask a question
    </Button>
  );
}

export function JoinButton({ postId, signedIn, joined, priceLabel, payByQr }: { postId: string; signedIn: boolean; joined: boolean; priceLabel: string; payByQr?: boolean }) {
  const router = useRouter();
  if (joined) return <Button disabled variant="secondary">Joined ✓</Button>;
  if (!signedIn) return <Button onClick={() => router.push(`/signup/student?next=/classes/${postId}`)}>Join class — {priceLabel}</Button>;
  return (
    <ActionButton variant="default" size="default" action={() => joinPostAction(postId)} confirm={payByQr ? `Joining adds a ${priceLabel} class fee. Next you'll pay the teacher by scanning their UPI QR and upload the payment screenshot.` : `Joining adds a ${priceLabel} class fee to your account. Pay it the way your teacher tells you; the platform marks it paid.`}>
      Join class — {priceLabel}
    </ActionButton>
  );
}

const postFields: Field[] = [
  { name: "title", label: "Title", required: true, span: 2, placeholder: "Beginner Kathak — weekend batch" },
  { name: "subject", label: "Subject", placeholder: "Kathak" },
  { name: "mode", label: "Mode", type: "select", options: [{ value: "ONLINE", label: "Online" }, { value: "IN_PERSON", label: "In person" }, { value: "HYBRID", label: "Hybrid" }] },
  { name: "schedule", label: "When", placeholder: "Sat & Sun, 10–11 am, from 6 Dec", span: 2 },
  { name: "location", label: "Where", placeholder: "Studio address or 'Zoom'", span: 2 },
  { name: "summary", label: "One-line summary", span: 2, placeholder: "Shown on the class card" },
  { name: "body", label: "Full details", type: "textarea", required: true, span: 2, help: "Level, what you'll cover, what to bring, refund policy." },
  { name: "faqs", label: "Quick questions for students", type: "textarea", span: 2, placeholder: "Q: Do I need any experience?\nA: No, beginners are welcome.\n\nQ: What should I bring?\nA: Water, a towel and comfortable shoes.", help: "Students tap these in the chat and get your answer instantly. Start questions with Q: and answers with A:. Fee, timings and location questions are added automatically." },
  { name: "publish", label: "Publish now", type: "switch", placeholder: "Visible on the marketplace" },
];
const timetableSection: Field[] = [{ name: "_tt", label: "Class timetable", type: "section" }, ...timetableFields({ optional: true })];

export function PostEditor({ post, autoOpen, hasQr = true }: { autoOpen?: boolean; hasQr?: boolean; post?: { id: string; title: string; subject: string | null; summary: string | null; body: string; schedule: string | null; mode: string | null; location: string | null; status: string; faqs?: unknown } }) {
  const initial = post
    ? { ...post, faqs: faqToText(readFaqs(post.faqs)), subject: post.subject ?? "", summary: post.summary ?? "", schedule: post.schedule ?? "", mode: post.mode ?? "", location: post.location ?? "", publish: post.status === "PUBLISHED" }
    : { publish: hasQr, ...timetableDefaults(), startDate: "" };
  const router = useRouter();
  const [open, setOpen] = useState(!!autoOpen);
  return (
    <FormDialog
      wide
      open={open}
      onOpenChange={(o) => { setOpen(o); if (!o && autoOpen) router.replace("/t/posts", { scroll: false }); }}
      title={post ? "Edit class" : "New class post"}
      description="Every student who joins pays ₹100 (₹70 to you, ₹30 platform fee)."
      trigger={post ? <Button variant="ghost" size="sm"><Pencil className="size-3.5" /> Edit</Button> : <Button><Plus className="size-4" /> New class</Button>}
      fields={(post ? (post.status === "PUBLISHED" ? postFields.filter((f) => f.name !== "publish") : postFields) : [...postFields, ...timetableSection]).filter((f) => hasQr || f.name !== "publish")}
      after={hasQr ? undefined : <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">This class is saved as a draft. <a href="/t/earnings" className="font-medium underline">Add your payment QR</a> to publish it — it&apos;s required so students can pay you.</p>}
      initial={initial}
      action={async (v) => {
        if (post) return upsertPostAction(post.id, v);
        const tt = readTimetable(v);
        if (tt && "error" in tt) return { ok: false, error: tt.error };
        const input = { ...v, schedule: v.schedule || tt?.label || "", ...(tt ? { timetable: { starts: tt.starts, durationMin: v.durationMin } } : {}) };
        return upsertPostAction(null, input);
      }}
      submitLabel={post ? "Save" : "Create"}
    />
  );
}

export function PostStatusButtons({ id, status }: { id: string; status: string }) {
  return (
    <div className="flex gap-1">
      {status !== "PUBLISHED" && <ActionButton size="sm" action={() => setPostStatusAction(id, "PUBLISHED")}>Publish</ActionButton>}
      {status === "PUBLISHED" && <ActionButton size="sm" variant="ghost" action={() => setPostStatusAction(id, "DRAFT")}>Unpublish</ActionButton>}
      {status !== "ARCHIVED" && <ActionButton size="sm" variant="ghost" action={() => setPostStatusAction(id, "ARCHIVED")} confirm="Archived classes are hidden from students. Existing chats stay available.">Archive</ActionButton>}
    </div>
  );
}

export function CopyLink({ path }: { path: string }) {
  return <Button variant="ghost" size="sm" onClick={() => { void navigator.clipboard.writeText(location.origin + path); toast.success("Link copied"); }}>Copy link</Button>;
}

export function BecomeTeacherButton() {
  const router = useRouter();
  const { exec, pending } = useAction(becomeTeacherAction, { refresh: false, onSuccess: (d) => d && router.push(d.to) });
  return <Button loading={pending} onClick={() => exec()}><Plus className="size-4" /> Start teaching and post a class</Button>;
}

export function ChoosePlanButton({ interval, current }: { interval: "MONTHLY" | "YEARLY"; current: boolean }) {
  const { exec, pending } = useAction(setBillingIntervalAction);
  if (current) return <Button className="w-full" variant="outline" disabled>Your plan</Button>;
  return <Button className="w-full" loading={pending} onClick={() => exec(interval)}>Switch to {interval === "YEARLY" ? "yearly" : "monthly"}</Button>;
}
