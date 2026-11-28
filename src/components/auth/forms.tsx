"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { loginAction, forgotPasswordAction, resetPasswordAction, registerOrgAction, acceptInviteAction } from "@/server/actions/auth";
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

export function LoginForm() {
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
        const r = await loginAction({ email, password, next: params.get("next") ?? undefined });
        if (r.ok) router.replace(r.data!.to); else { setError(r.error); setBusy(false); }
      }}
    >
      <F label="Email"><Input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@academy.com" /></F>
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

export function RegisterForm() {
  const router = useRouter();
  const [v, setV] = useState({ orgName: "", slug: "", orgEmail: "", phone: "", city: "", category: "", adminName: "", adminEmail: "", password: "" });
  const [slugTouched, setSlugTouched] = useState(false);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setV((o) => ({ ...o, [k]: val, ...(k === "orgName" && !slugTouched ? { slug: slugify(val) } : {}) }));
  };
  return (
    <form className="flex flex-col gap-4" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true);
      const r = await registerOrgAction(v);
      if (r.ok) router.replace(r.data!.to); else { setErrs(r.fieldErrors ?? {}); toast.error(r.error); setBusy(false); }
    }}>
      <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Your organisation</div>
      <F label="Organisation name" error={errs.orgName}><Input required value={v.orgName} onChange={set("orgName")} placeholder="Bright Academy" /></F>
      <F label="Public URL" error={errs.slug}>
        <div className="flex items-center rounded-md border border-input shadow-sm focus-within:ring-2 focus-within:ring-ring/40">
          <span className="pl-3 text-sm text-muted-foreground">/organisation/</span>
          <input className="h-9 flex-1 bg-transparent pr-3 text-sm outline-none" required value={v.slug} onChange={(e) => { setSlugTouched(true); setV({ ...v, slug: slugify(e.target.value) }); }} />
        </div>
      </F>
      <div className="grid grid-cols-2 gap-3">
        <F label="Contact email" error={errs.orgEmail}><Input type="email" required value={v.orgEmail} onChange={set("orgEmail")} /></F>
        <F label="Phone" error={errs.phone}><Input required value={v.phone} onChange={set("phone")} /></F>
        <F label="City"><Input value={v.city} onChange={set("city")} /></F>
        <F label="What do you teach?"><Input value={v.category} onChange={set("category")} placeholder="Languages, dance…" /></F>
      </div>
      <div className="mt-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Your admin account</div>
      <F label="Your name" error={errs.adminName}><Input required value={v.adminName} onChange={set("adminName")} /></F>
      <F label="Email" error={errs.adminEmail}><Input type="email" required value={v.adminEmail} onChange={set("adminEmail")} /></F>
      <F label="Password" error={errs.password}><Input type="password" required value={v.password} onChange={set("password")} autoComplete="new-password" /></F>
      <Button loading={busy} type="submit">Submit for approval</Button>
      <p className="text-center text-sm text-muted-foreground">Already registered? <Link href="/login" className="text-primary hover:underline">Sign in</Link></p>
    </form>
  );
}

export function InviteForm({ token, email, name, hasAccount }: { token: string; email: string; name: string; hasAccount: boolean }) {
  const router = useRouter();
  const [n, setN] = useState(name), [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [errs, setErrs] = useState<Record<string, string>>({});
  return (
    <form className="flex flex-col gap-4" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true);
      const r = await acceptInviteAction({ token, name: n, password: pw || undefined });
      if (r.ok) router.replace(r.data!.to); else { setErrs(r.fieldErrors ?? {}); toast.error(r.error); setBusy(false); }
    }}>
      <F label="Email"><Input value={email} disabled /></F>
      {!hasAccount && <F label="Your name" error={errs.name}><Input required value={n} onChange={(e) => setN(e.target.value)} /></F>}
      <F label={hasAccount ? "Your existing password" : "Choose a password"} error={errs.password}>
        <Input type="password" required={!hasAccount} value={pw} onChange={(e) => setPw(e.target.value)} autoComplete={hasAccount ? "current-password" : "new-password"} />
      </F>
      <Button loading={busy} type="submit">Accept invitation</Button>
    </form>
  );
}
