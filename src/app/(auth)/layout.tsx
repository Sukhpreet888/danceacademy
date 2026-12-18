import Link from "next/link";
import { BookOpenCheck, Search, UserRoundCheck } from "lucide-react";
import { PublicHeader } from "@/components/market/public-header";
import { MARKET } from "@/lib/marketplace";

// Sign in, sign up and password pages share the landing page's look:
// soft brand gradient, glow, the public header, and a white card for the form.
const steps = [
  { icon: Search, text: "Pick a subject, your class, your board and a time." },
  { icon: BookOpenCheck, text: `Try 3 live demo classes for ₹${MARKET.demoFee / 100}.` },
  { icon: UserRoundCheck, text: `Learn Monday to Friday with the teacher you choose, ₹${MARKET.classPrice / 100} a class.` },
];

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-gradient-to-b from-primary/15 via-primary/[0.06] to-background">
      <div aria-hidden className="pointer-events-none absolute -top-40 left-1/2 size-[42rem] -translate-x-1/2 rounded-full bg-primary/20 blur-3xl" />
      <div className="relative flex flex-1 flex-col">
        <PublicHeader />
        <main className="mx-auto grid w-full max-w-6xl flex-1 items-center gap-12 px-6 py-10 lg:grid-cols-2 lg:py-16">
          <section className="hidden lg:block" data-testid="auth-hero">
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-primary/20 bg-background/70 px-3 py-1 text-xs font-medium text-primary shadow-sm backdrop-blur">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo.png" alt="" width={16} height={16} className="size-4 rounded" /> Nexora Tutors · Where Tutors Meet Learners.
            </div>
            <h2 className="text-5xl font-semibold tracking-tight">Find your tutor.<br /> Learn online.</h2>
            <p className="mt-5 max-w-md text-lg text-muted-foreground">Students try 3 demo classes with matching teachers, then learn with the one they choose.</p>
            <ul className="mt-8 flex max-w-md flex-col gap-3">
              {steps.map((s) => (
                <li key={s.text} className="flex items-center gap-3 rounded-2xl border border-border/60 bg-card/80 p-3 text-sm shadow-card backdrop-blur">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><s.icon className="size-4" /></span>
                  {s.text}
                </li>
              ))}
            </ul>
            <p className="mt-6 text-sm text-muted-foreground">Teachers: ₹{MARKET.subscriptionPrice / 100}/month or ₹{(MARKET.yearlyPrice / 100).toLocaleString("en-IN")}/year · free for students to sign up</p>
          </section>
          <div className="mx-auto w-full max-w-md rounded-3xl border border-border/60 bg-card p-6 shadow-lg sm:p-8">{children}</div>
        </main>
        <footer className="py-6 text-center text-xs text-muted-foreground">
          © {new Date().getFullYear()} Nexora Tutors · <Link href="/pricing" className="hover:underline">Pricing</Link> · <Link href="/affiliates" className="hover:underline">Affiliate programme</Link>
        </footer>
      </div>
    </div>
  );
}
