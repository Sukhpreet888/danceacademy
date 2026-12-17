"use client";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { learnerSignupAction, resendStudentCodeAction, teacherSignupAction, verifyStudentCodeAction } from "@/server/actions/market";

function F({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label>{label}</Label>
      {children}
      {error ? <p className="text-xs text-destructive">{error}</p> : hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export function SignupForm({ kind }: { kind: "teacher" | "student" }) {
  const router = useRouter();
  const params = useSearchParams();
  const [v, setV] = useState({ name: "", email: "", phone: "", parentPhone: "", password: "", headline: "", subjects: "", plan: params.get("plan") === "YEARLY" ? "YEARLY" : "MONTHLY" });
  const [codeSentTo, setCodeSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fe, setFe] = useState<Record<string, string>>({});
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value });
  if (codeSentTo) return <CodeStep email={codeSentTo} next={params.get("next") ?? undefined} onBack={() => setCodeSentTo(null)} />;
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true); setError(null); setFe({});
        const r = kind === "teacher" ? await teacherSignupAction({ ...v, next: params.get("next") ?? undefined }) : await learnerSignupAction({ ...v, next: params.get("next") ?? undefined });
        if (r.ok && r.data && "codeSentTo" in r.data && r.data.codeSentTo) { setCodeSentTo(r.data.codeSentTo); setBusy(false); return; }
        if (r.ok && r.data && "to" in r.data && r.data.to) { router.replace(r.data.to); router.refresh(); } else if (!r.ok) { setError(r.error); setFe(r.fieldErrors ?? {}); setBusy(false); }
      }}
    >
      <F label="Your name" error={fe.name}><Input required autoComplete="name" value={v.name} onChange={set("name")} /></F>
      <F label="Email" error={fe.email}><Input type="email" required autoComplete="email" value={v.email} onChange={set("email")} /></F>
      {kind === "student" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <F label="Your phone" error={fe.phone}><Input type="tel" required inputMode="tel" autoComplete="tel" placeholder="98765 43210" value={v.phone} onChange={set("phone")} /></F>
          <F label="Parent's phone" error={fe.parentPhone}><Input type="tel" required inputMode="tel" placeholder="98765 43210" value={v.parentPhone} onChange={set("parentPhone")} /></F>
        </div>
      )}
      <F label="Password" error={fe.password} hint="At least 8 characters, with a letter and a number."><Input type="password" required autoComplete="new-password" value={v.password} onChange={set("password")} /></F>
      {kind === "teacher" && (
        <>
          <F label="Headline (optional)" error={fe.headline}><Input value={v.headline} onChange={set("headline")} placeholder="Kathak teacher, 10 years on stage" /></F>
          <F label="Subjects (optional)" error={fe.subjects} hint="Comma-separated, e.g. Kathak, Bollywood"><Input value={v.subjects} onChange={set("subjects")} /></F>
          <F label="Plan" error={fe.plan} hint="Same features on either plan. You can switch later.">
            <div className="grid grid-cols-2 gap-2">
              {([["MONTHLY", "Monthly", "₹200 / month"], ["YEARLY", "Yearly", "₹2,000 / year · 2 months free"]] as const).map(([k, l, p]) => (
                <button key={k} type="button" onClick={() => setV({ ...v, plan: k })} className={`rounded-lg border p-3 text-left text-sm transition-colors ${v.plan === k ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:bg-accent"}`}>
                  <div className="font-medium">{l}</div><div className="text-xs text-muted-foreground">{p}</div>
                </button>
              ))}
            </div>
          </F>
        </>
      )}
      {error && <div className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">{error}</div>}
      <Button type="submit" loading={busy} className="w-full">{kind === "teacher" ? "Create teacher account" : "Create account"}</Button>
    </form>
  );
}

/** Student sign-up, step 2: enter the 6-digit code that was emailed. */
function CodeStep({ email, next, onBack }: { email: string; next?: string; onBack: () => void }) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ error?: string; info?: string }>({});
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true); setMsg({});
        const r = await verifyStudentCodeAction({ email, code, next });
        if (r.ok) { router.replace(r.data!.to); router.refresh(); } else { setMsg({ error: r.error }); setBusy(false); }
      }}
    >
      <div className="rounded-lg border bg-muted/40 px-4 py-3 text-sm">
        We sent a 6-digit code to <span className="font-medium">{email}</span>. It works for 10 minutes. Check your spam folder if you don't see it.
      </div>
      <F label="Code from the email">
        <Input autoFocus required inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="123456" className="text-center text-lg tracking-[0.4em]"
          value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} />
      </F>
      {msg.error && <div className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">{msg.error}</div>}
      {msg.info && <div className="rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{msg.info}</div>}
      <Button type="submit" loading={busy} disabled={code.length !== 6} className="w-full">Confirm and create account</Button>
      <div className="flex items-center justify-between text-sm">
        <button type="button" className="text-muted-foreground hover:underline" onClick={onBack}>← Change details</button>
        <button type="button" className="text-primary hover:underline" onClick={async () => {
          setMsg({});
          const r = await resendStudentCodeAction(email);
          setMsg(r.ok ? { info: "New code sent. The old one no longer works." } : { error: r.error });
        }}>Send a new code</button>
      </div>
    </form>
  );
}
