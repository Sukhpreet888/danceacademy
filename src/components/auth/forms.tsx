"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { loginAction, forgotPasswordAction, resetPasswordAction } from "@/server/actions/auth";
import { slugify } from "@/lib/utils";

function F({ label, error, children, right }: { label: string; error?: string; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between"><Label>{label}</Label>{right}</div>
      {children}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

export function LoginForm({ portal }: { portal?: "superadmin" } = {}) {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true); setError(null);
        const r = await loginAction({ email, password, next: params.get("next") ?? undefined, portal });
        if (r.ok) router.replace(r.data!.to); else { setError(r.error); setBusy(false); }
      }}
    >
      <F label="Email"><Input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" /></F>
      <F label="Password" right={<Link href="/forgot-password" className="text-xs text-primary hover:underline">Forgot password?</Link>}>
        <Input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
      </F>
      {error && <div className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">{error}</div>}
      <Button type="submit" loading={busy} className="w-full">Sign in</Button>
    </form>
  );
}

export function ForgotForm() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null | undefined>(undefined);
  if (done !== undefined) return (
    <div className="flex flex-col gap-3 text-sm">
      <div className="rounded-md border bg-muted/40 p-4">If an account exists for <b>{email}</b>, we&apos;ve sent a link to reset the password. It expires in 60 minutes.</div>
      {done && <div className="rounded-md border border-dashed p-3 text-xs">Development mode — reset link: <Link className="break-all text-primary underline" href={done.replace(/^https?:\/\/[^/]+/, "")}>{done}</Link></div>}
      <Link href="/login" className="text-primary hover:underline">Back to sign in</Link>
    </div>
  );
  return (
    <form className="flex flex-col gap-4" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true);
      const r = await forgotPasswordAction({ email });
      setBusy(false);
      if (r.ok) setDone(r.data?.devLink ?? null); else toast.error(r.error);
    }}>
      <F label="Email"><Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></F>
      <Button loading={busy} type="submit">Send reset link</Button>
      <Link href="/login" className="text-center text-sm text-muted-foreground hover:text-foreground">Back to sign in</Link>
    </form>
  );
}

export function ResetForm({ token }: { token: string }) {
  const router = useRouter();
  const [pw, setPw] = useState(""), [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string>();
  return (
    <form className="flex flex-col gap-4" onSubmit={async (e) => {
      e.preventDefault();
      if (pw !== pw2) return setErr("Passwords don't match");
      setBusy(true);
      const r = await resetPasswordAction({ token, password: pw });
      setBusy(false);
      if (r.ok) { toast.success(r.message); router.replace("/login"); } else setErr(r.error);
    }}>
      <F label="New password"><Input type="password" required value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" /></F>
      <F label="Confirm password" error={err}><Input type="password" required value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" /></F>
      <p className="text-xs text-muted-foreground">At least 8 characters with a letter and a number.</p>
      <Button loading={busy} type="submit">Update password</Button>
    </form>
  );
}
