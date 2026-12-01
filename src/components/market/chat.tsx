"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Bot, Send, Sparkles, UserRound } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Switch } from "@/components/ui/misc";
import { cn } from "@/lib/utils";
import { chatMessagesAction, setChatAiAction, studentMessageAction, teacherReplyAction } from "@/server/actions/market";

export interface ChatMsg { id: string; role: "STUDENT" | "AI" | "TEACHER" | "SYSTEM"; body: string; at: string }

export function ChatPanel({
  chatId, viewer, initial, aiEnabled: aiInit, canEnableAi, teacherName, studentName, aiReady = true,
}: {
  /** False when the site has no Claude API key: the assistant can't answer anyone. */
  aiReady?: boolean;
  chatId: string;
  viewer: "STUDENT" | "TEACHER";
  initial: ChatMsg[];
  aiEnabled: boolean;
  canEnableAi: boolean;
  teacherName: string;
  studentName: string;
}) {
  const [messages, setMessages] = useState<ChatMsg[]>(initial);
  const [ai, setAi] = useState(aiInit);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [toggling, setToggling] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  const refresh = useCallback(async () => {
    const r = await chatMessagesAction(chatId);
    if (r.ok && r.data) { setMessages(r.data.messages as ChatMsg[]); setAi(r.data.aiEnabled); }
  }, [chatId]);

  useEffect(() => {
    const id = setInterval(() => { if (document.visibilityState === "visible") void refresh(); }, 4000);
    return () => clearInterval(id);
  }, [refresh]);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [messages.length, sending]);

  async function send() {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    setMessages((m) => [...m, { id: `tmp-${Date.now()}`, role: viewer, body, at: new Date().toISOString() }]);
    setText("");
    const r = viewer === "STUDENT" ? await studentMessageAction(chatId, { body }) : await teacherReplyAction(chatId, { body });
    if (!r.ok) { toast.error(r.error); setText(body); }
    await refresh();
    setSending(false);
  }

  const label = (m: ChatMsg) => m.role === "AI" ? (viewer === "TEACHER" ? "Assistant (for you)" : "Class assistant") : m.role === "TEACHER" ? teacherName : studentName;
  return (
    <div className="flex h-[calc(100vh-13rem)] min-h-[420px] flex-col overflow-hidden rounded-xl border bg-card">
      {viewer === "TEACHER" && !aiReady && (
        <div className="border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          The class assistant isn&apos;t set up on this site yet, so it can&apos;t answer. Reply to students yourself for now. The platform admin can turn it on by adding a Claude API key.
        </div>
      )}
      {viewer === "TEACHER" && aiReady && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/30 px-4 py-2.5 text-sm">
          <div className="flex items-center gap-2"><Sparkles className="size-4 text-primary" />
            {ai ? "The assistant is answering this student's questions." : canEnableAi ? "You've taken over — the assistant is paused." : "Teacher-only chat (started without an AI chat from your quota)."}
          </div>
          {canEnableAi && (
            <label className="flex items-center gap-2 text-xs font-medium">
              Assistant
              <Switch checked={ai} disabled={toggling} onCheckedChange={async (c) => {
                setToggling(true);
                const r = await setChatAiAction(chatId, c);
                if (r.ok) { toast.success(r.message); await refresh(); } else toast.error(r.error);
                setToggling(false);
              }} />
            </label>
          )}
        </div>
      )}
      <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
        {messages.map((m) => {
          if (m.role === "SYSTEM") return <div key={m.id} className="mx-auto max-w-md rounded-full bg-muted px-3 py-1 text-center text-xs text-muted-foreground">{m.body}</div>;
          const mine = m.role === viewer;
          return (
            <div key={m.id} className={cn("flex gap-2", mine && "flex-row-reverse")}>
              <div className={cn("mt-5 flex size-7 shrink-0 items-center justify-center rounded-full", m.role === "AI" ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground")}>
                {m.role === "AI" ? <Bot className="size-4" /> : <UserRound className="size-4" />}
              </div>
              <div className={cn("flex max-w-[80%] flex-col", mine && "items-end")}>
                <div className="mb-0.5 text-[11px] text-muted-foreground">{mine ? "You" : label(m)} · {new Date(m.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</div>
                <div className={cn("whitespace-pre-wrap rounded-2xl px-3.5 py-2 text-sm leading-relaxed", mine ? "bg-primary text-primary-foreground" : m.role === "AI" ? "border border-primary/20 bg-primary/5" : "bg-muted")}>{m.body}</div>
              </div>
            </div>
          );
        })}
        {sending && viewer === "STUDENT" && ai && aiReady && (
          <div className="flex items-center gap-2 text-xs text-muted-foreground"><Bot className="size-4 animate-pulse text-primary" /> The assistant is typing…</div>
        )}
        <div ref={end} />
      </div>
      <form className="flex items-end gap-2 border-t p-3" onSubmit={(e) => { e.preventDefault(); void send(); }}>
        <Textarea
          value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={4000}
          placeholder={viewer === "STUDENT" ? "Ask about timings, level, what to bring…" : "Reply to the student…"}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } }}
          className="min-h-0 resize-none"
        />
        <Button type="submit" size="icon" loading={sending} disabled={!text.trim()} aria-label="Send"><Send className="size-4" /></Button>
      </form>
    </div>
  );
}
