import Link from "next/link";
import { ArrowRight, CalendarDays, Wallet, Handshake, Megaphone, GraduationCap, Search, BookOpenCheck, UserRoundCheck, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PublicHeader } from "@/components/market/public-header";
import { PlanCards } from "@/components/market/plan-cards";
import { MARKET } from "@/lib/marketplace";
import { DEFAULT_SUBJECTS, GRADES } from "@/lib/tutoring";
import { subjectList } from "@/server/marketplace/tutoring";

export const dynamic = "force-dynamic";

const demoFee = `₹${MARKET.demoFee / 100}`;
const classFee = `₹${MARKET.classPrice / 100}`;

const steps = [
  { icon: Search, title: "Tell us what you need", text: "Pick a subject, your class (1–12), your board and a weekly time that suits you." },
  { icon: BookOpenCheck, title: "Try 3 demo classes", text: `See up to 5 matching teachers and take 3 live demo classes for ${demoFee}.` },
  { icon: UserRoundCheck, title: "Choose your teacher", text: `Learn every week with the teacher you liked best, ${classFee} a class.` },
];

const features = [
  { icon: Megaphone, title: "Get matched with students", text: "Set your subjects, classes, boards and weekly time slots. Students who pick them see you and book a demo." },
  { icon: CalendarDays, title: "Live online classes", text: "Teach on your own Zoom link. Demos and weekly classes are in your calendar; press Start class." },
  { icon: Wallet, title: `Earn ${classFee} per student`, text: `Students pay ${classFee} per class, straight to your own UPI QR. You keep all of it.` },
  { icon: Handshake, title: "Affiliates earn 20%", text: `Refer teachers and earn ${MARKET.affiliateRateBps / 100}% of every subscription they buy, for as long as they teach.` },
];

const faqs = [
  { q: "How much do the demo classes cost?", a: `${demoFee} per subject gets you 3 live demo classes with different matching teachers. You pay by UPI QR and upload the screenshot; we approve it and you can book.` },
  { q: "How do weekly classes work?", a: `After your 3 demos you choose one teacher for that subject. You have one class every week at your time, ${classFee} a class, paid to the teacher before each class.` },
  { q: "Can I learn more than one subject?", a: "Yes. Add each subject separately. Each subject has its own demos, its own teacher and its own weekly time." },
  { q: "Where do the classes happen?", a: "Online, on the teacher's video link (usually Zoom). The Join button opens 5 minutes before the class starts." },
  { q: "I'm a teacher. What does it cost?", a: `One subscription, ₹${MARKET.subscriptionPrice / 100} a month or ₹${MARKET.yearlyPrice / 100} a year. Every class fee goes to you.` },
];

const tints = [
  "bg-emerald-100 text-emerald-950 dark:bg-emerald-500/15 dark:text-emerald-50",
  "bg-primary/15 text-foreground dark:bg-primary/20",
  "bg-amber-100 text-amber-950 dark:bg-amber-500/15 dark:text-amber-50",
  "bg-sky-100 text-sky-950 dark:bg-sky-500/15 dark:text-sky-50",
  "bg-rose-100 text-rose-950 dark:bg-rose-500/15 dark:text-rose-50",
];

export default async function Home() {
  const subjects = await subjectList().catch(() => [...DEFAULT_SUBJECTS]);
  return (
    <div className="min-h-screen bg-background">
      <div className="relative overflow-hidden bg-gradient-to-b from-primary/15 via-primary/[0.06] to-background">
        <div aria-hidden className="pointer-events-none absolute -top-40 left-1/2 size-[42rem] -translate-x-1/2 rounded-full bg-primary/20 blur-3xl" />
        <div className="relative">
          <PublicHeader />
          <section className="mx-auto max-w-6xl px-6 pb-16 pt-12 text-center sm:pt-20">
            <div className="mx-auto mb-6 inline-flex items-center gap-2 rounded-full border border-primary/20 bg-background/70 px-3 py-1 text-xs font-medium text-primary shadow-sm backdrop-blur">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo.png" alt="" width={16} height={16} className="size-4 rounded" /> Nexora Tutors · Where Tutors Meet Learners.
            </div>
            <h1 className="mx-auto max-w-3xl text-4xl font-semibold tracking-tight sm:text-6xl">Find your tutor.<br className="hidden sm:block" /> Learn online.</h1>
            <p className="mx-auto mt-5 max-w-2xl text-lg text-muted-foreground">Students try 3 demo classes with matching teachers, then learn every week with the one they choose. Teachers get matched students, live online classes and {classFee} for every class.</p>

            <form action="/signup/student" className="mx-auto mt-8 flex max-w-2xl flex-col gap-2 rounded-2xl border border-border/60 bg-card p-2 text-left shadow-lg sm:flex-row sm:items-center sm:rounded-full">
              <label className="flex flex-1 items-center gap-2 px-3">
                <GraduationCap className="size-4 shrink-0 text-muted-foreground" />
                <span className="sr-only">Subject</span>
                <select name="subject" defaultValue="" className="h-10 w-full bg-transparent text-sm outline-none">
                  <option value="" disabled>Choose a subject</option>
                  {subjects.map((s) => <option key={s}>{s}</option>)}
                </select>
              </label>
              <span className="hidden h-6 w-px bg-border sm:block" />
              <label className="flex flex-1 items-center gap-2 px-3">
                <BookOpenCheck className="size-4 shrink-0 text-muted-foreground" />
                <span className="sr-only">Class</span>
                <select name="grade" defaultValue="" className="h-10 w-full bg-transparent text-sm outline-none">
                  <option value="" disabled>Your class</option>
                  {GRADES.map((g) => <option key={g} value={g}>Class {g}</option>)}
                </select>
              </label>
              <Button type="submit" size="lg" className="rounded-full">Find a tutor <ArrowRight /></Button>
            </form>
            <p className="mt-4 text-sm text-muted-foreground">Are you a teacher? <Link href="/signup/teacher" className="font-medium text-primary hover:underline">Start teaching →</Link></p>

            <div className="mx-auto mt-12 grid max-w-5xl grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {subjects.slice(0, 10).map((s, n) => (
                <Link key={s} href="/signup/student" className={`flex h-28 flex-col justify-between rounded-2xl p-4 text-left transition hover:-translate-y-0.5 hover:shadow-md ${tints[n % tints.length]}`}>
                  <span className="flex size-8 items-center justify-center rounded-full bg-background/70 text-sm font-semibold">{s[0]}</span>
                  <span className="text-sm font-semibold">{s}</span>
                </Link>
              ))}
            </div>
          </section>
        </div>
      </div>

      <section className="mx-auto max-w-6xl px-6 py-16">
        <h2 className="text-center text-3xl font-semibold tracking-tight">How it works</h2>
        <p className="mx-auto mt-2 max-w-xl text-center text-sm text-muted-foreground">Classes 1–12 · CBSE, ICSE, State Board, IB and IGCSE · live online</p>
        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {steps.map((s, n) => (
            <div key={s.title} className="relative rounded-2xl border border-border/60 bg-card p-6 shadow-card">
              <span className="absolute right-5 top-5 text-4xl font-semibold text-primary/15">{n + 1}</span>
              <span className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary"><s.icon className="size-5" /></span>
              <h3 className="mt-4 font-semibold">{s.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{s.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-canvas py-16">
        <div className="mx-auto max-w-6xl px-6">
          <h2 className="text-center text-3xl font-semibold tracking-tight">For teachers</h2>
          <p className="mx-auto mt-2 max-w-xl text-center text-sm text-muted-foreground">Teach from home. We bring you students who match your subjects and your time.</p>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {features.map((f) => (
              <div key={f.title} className="rounded-2xl border border-border/60 bg-card p-6 shadow-card">
                <span className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary"><f.icon className="size-5" /></span>
                <h3 className="mt-4 font-semibold">{f.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{f.text}</p>
              </div>
            ))}
          </div>
          <div className="mx-auto mt-14 max-w-3xl">
            <h3 className="text-center text-2xl font-semibold">Teacher plans</h3>
            <p className="mb-8 mt-2 text-center text-sm text-muted-foreground">One plan, paid monthly or yearly. Students always pay {classFee} per class they join.</p>
            <PlanCards action={(k) => <Button asChild className="w-full" variant={k === "YEARLY" ? "default" : "outline"}><Link href={`/signup/teacher?plan=${k}`}>Choose {k === "YEARLY" ? "yearly" : "monthly"}</Link></Button>} />
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-3xl px-6 py-16">
        <h2 className="text-center text-3xl font-semibold tracking-tight">Frequently asked questions</h2>
        <div className="mt-8 flex flex-col gap-3">
          {faqs.map((f) => (
            <details key={f.q} className="group rounded-2xl border border-border/60 bg-card px-5 py-4 shadow-card">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-medium">
                {f.q}<span className="text-xl leading-none text-muted-foreground transition group-open:rotate-45">+</span>
              </summary>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-6 pb-20">
        <div className="flex flex-col items-center gap-4 rounded-3xl bg-gradient-to-r from-primary to-primary/80 px-6 py-12 text-center text-primary-foreground">
          <Video className="size-8" />
          <h2 className="text-2xl font-semibold sm:text-3xl">Start with 3 demo classes</h2>
          <p className="max-w-lg text-sm opacity-90">Meet matching teachers live online, then choose the one you like.</p>
          <div className="flex flex-wrap justify-center gap-3">
            <Button asChild size="lg" variant="secondary"><Link href="/signup/student">Find a tutor</Link></Button>
            <Button asChild size="lg" variant="outline" className="border-primary-foreground/40 bg-transparent text-primary-foreground hover:bg-primary-foreground/10 hover:text-primary-foreground"><Link href="/signup/teacher">Start teaching</Link></Button>
          </div>
        </div>
      </section>

      <footer className="border-t py-8 text-center text-xs text-muted-foreground">
        © {new Date().getFullYear()} Nexora Tutors · <Link href="/pricing" className="hover:underline">Pricing</Link> · <Link href="/affiliates" className="hover:underline">Affiliate programme</Link>
      </footer>
    </div>
  );
}
