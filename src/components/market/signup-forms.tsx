"use client";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { learnerSignupAction, teacherSignupAction } from "@/server/actions/market";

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
  const [v, setV] = useState({ name: "", email: "", password: "", headline: "", subjects: "", plan: params.get("plan") === "YEARLY" ? "YEARLY" : "MONTHLY" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fe, setFe] = useState<Record<string, string>>({});
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value });
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true); setError(null); setFe({});
        const r = kind === "teacher" ? await teacherSignupAction({ ...v, next: params.get("next") ?? undefined }) : await learnerSignupAction({ ...v, next: params.get("next") ?? undefined });
        if (r.ok) { router.replace(r.data!.to); router.refresh(); } else { setError(r.error); setFe(r.fieldErrors ?? {}); setBusy(false); }
      }}
    >
      <F label="Your name" error={fe.name}><Input required autoComplete="name" value={v.name} onChange={set("name")} /></F>
      <F label="Email" error={fe.email}><Input type="email" required autoComplete="email" value={v.email} onChange={set("email")} /></F>
      <F label="Password" error={fe.password} hint="At least 8 characters, with a letter and a number."><Input type="password" required autoComplete="new-password" value={v.password} onChange={set("password")} /></F>
      {kind === "teacher" && (
        <>
          <F label="Headline (optional)" error={fe.headline}><Input value={v.headline} onChange={set("headline")} placeholder="Kathak teacher, 10 years on stage" /></F>
          <F label="Subjects (optional)" error={fe.subjects} hint="Comma-separated, e.g. Kathak, Bollywood"><Input value={v.subjects} onChange={set("subjects")} /></F>
          <F label="Plan" error={fe.plan} hint="200 AI chats every month on either plan. You can switch later.">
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
