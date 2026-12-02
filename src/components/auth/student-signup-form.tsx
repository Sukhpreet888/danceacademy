"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { studentSignupAction } from "@/server/actions/auth";

function F({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label>{label}</Label>
      {children}
      {error ? <p className="text-xs text-destructive">{error}</p> : hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export function StudentSignupForm({ slug, academies }: { slug?: string; academies?: { slug: string; name: string }[] }) {
  const router = useRouter();
  const [v, setV] = useState({ slug: slug ?? "", email: "", phone: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fe, setFe] = useState<Record<string, string>>({});
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setV({ ...v, [k]: e.target.value });
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true); setError(null); setFe({});
        const r = await studentSignupAction(v);
        if (r.ok) { router.replace(r.data!.to); router.refresh(); } else { setError(r.error); setFe(r.fieldErrors ?? {}); setBusy(false); }
      }}
    >
      {!slug && (
        <F label="Your academy" error={fe.slug}>
          <select required value={v.slug} onChange={set("slug")} className="h-9 rounded-md border bg-background px-3 text-sm">
            <option value="">Choose your academy…</option>
            {(academies ?? []).map((a) => <option key={a.slug} value={a.slug}>{a.name}</option>)}
          </select>
        </F>
      )}
      <F label="Email" error={fe.email} hint="The email your academy has on your record."><Input type="email" required autoComplete="email" value={v.email} onChange={set("email")} /></F>
      <F label="Phone number" error={fe.phone} hint="Your phone, or your parent's, as registered with the academy."><Input type="tel" required autoComplete="tel" value={v.phone} onChange={set("phone")} /></F>
      <F label="Choose a password" error={fe.password} hint="At least 8 characters, with a letter and a number. Already have a Batchwise account with this email? Use its password."><Input type="password" required autoComplete="new-password" value={v.password} onChange={set("password")} /></F>
      {error && <div className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">{error}</div>}
      <Button type="submit" loading={busy} className="w-full">Create my login</Button>
    </form>
  );
}
