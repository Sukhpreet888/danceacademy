import Link from "next/link";
import { ArrowRight, CalendarX2, BellRing, Wallet, ShieldCheck, Users, CalendarCheck2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getAuth } from "@/server/web/session";

const features = [
  { icon: CalendarCheck2, title: "Batches & recurring classes", text: "Create batches under each service, set Mon/Wed/Fri 6–7 pm once, and every class is generated — conflict-checked for every instructor." },
  { icon: CalendarX2, title: "Cancel one class, not the batch", text: "Cancel or reschedule a single session from the calendar. Students, parents and staff are notified instantly; the recurring schedule stays intact." },
  { icon: Wallet, title: "Fees from a real ledger", text: "Instalments, discounts, scholarships, late fees, refunds. Balances are computed from transactions — never overwritten. Printable receipts." },
  { icon: BellRing, title: "Reminders that just work", text: "Class and fee reminders over email, WhatsApp, SMS and in-app, with retries, de-duplication and per-student opt-outs." },
  { icon: Users, title: "Demo bookings that convert", text: "A public booking page per organisation, live seat availability, and one-click conversion of a demo into an enrolment." },
  { icon: ShieldCheck, title: "Isolated by design", text: "Every organisation's data is separated with PostgreSQL row-level security, role-based permissions and a full audit trail." },
];

export default async function Home() {
  const auth = await getAuth();
  return (
    <div className="min-h-screen bg-background">
      <header className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
        <Link href="/" className="flex items-center gap-2 font-semibold">
          <span className="flex size-7 items-center justify-center rounded-md bg-gradient-to-br from-indigo-500 to-violet-600 text-xs font-bold text-white">B</span>
          Batchwise
        </Link>
        <nav className="flex items-center gap-2">
          <Link href="/classes" className="text-sm text-muted-foreground hover:text-foreground">Classes</Link>
          <Link href="/signup/teacher" className="hidden text-sm text-muted-foreground hover:text-foreground sm:block">Teach</Link>
          {auth ? <Button asChild size="sm"><Link href="/login">Open dashboard</Link></Button> : (
            <>
              <Button asChild variant="ghost" size="sm"><Link href="/login">Sign in</Link></Button>
              <Button asChild size="sm"><Link href="/signup">Get started</Link></Button>
            </>
          )}
        </nav>
      </header>
      <section className="mx-auto max-w-6xl px-6 pb-16 pt-16 text-center sm:pt-24">
        <div className="mx-auto mb-5 inline-flex items-center gap-2 rounded-full border bg-muted/50 px-3 py-1 text-xs font-medium text-muted-foreground">
          For coaching institutes, language schools, academies &amp; studios
        </div>
        <h1 className="mx-auto max-w-3xl text-4xl font-semibold tracking-tight sm:text-6xl">Run every batch, class and fee from one calm dashboard.</h1>
        <p className="mx-auto mt-5 max-w-2xl text-lg text-muted-foreground">Batchwise gives each organisation its own workspace for services, batches, staff, students, schedules, demo bookings, fees and notifications.</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Button asChild size="lg"><Link href="/register">Register your organisation <ArrowRight /></Link></Button>
          <Button asChild size="lg" variant="outline"><Link href="/demo/bright-academy">Try a demo booking</Link></Button>
        </div>
      </section>
      <section className="mx-auto grid max-w-6xl gap-4 px-6 pb-24 sm:grid-cols-2 lg:grid-cols-3">
        {features.map((f) => (
          <div key={f.title} className="rounded-xl border bg-card p-6 shadow-card">
            <f.icon className="size-5 text-primary" />
            <h3 className="mt-4 font-semibold">{f.title}</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{f.text}</p>
          </div>
        ))}
      </section>
      <footer className="border-t py-8 text-center text-xs text-muted-foreground">© {new Date().getFullYear()} Batchwise</footer>
    </div>
  );
}
