import Link from "next/link";
import { ArrowRight, CalendarDays, Wallet, Handshake, Megaphone, GraduationCap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PublicHeader } from "@/components/market/public-header";
import { PlanCards } from "@/components/market/plan-cards";
import { MARKET } from "@/lib/marketplace";

const features = [
  { icon: Megaphone, title: "Get matched with students", text: "Set your subjects, classes, boards and weekly time slots. Students who pick them see you and book a demo." },
  { icon: CalendarDays, title: "Live online classes", text: "Teach on your own Zoom link. Demos and weekly classes are in your calendar; press Start class." },
  { icon: Wallet, title: `Earn ₹${MARKET.classPrice / 100} per student`, text: `Students pay ₹${MARKET.classPrice / 100} per class, straight to you. You keep all of it.` },
  { icon: GraduationCap, title: "For students: find the right tutor", text: `Pick a subject, your class, board and time, see up to 5 matching teachers and take 3 demo classes for ₹${MARKET.demoFee / 100}. Then choose your teacher.` },
  { icon: Handshake, title: "Affiliates earn 20%", text: `Refer teachers and earn ${MARKET.affiliateRateBps / 100}% of every subscription they buy, for as long as they teach.` },
];

export default function Home() {
  return (
    <div className="min-h-screen bg-background">
      <PublicHeader />
      <section className="mx-auto max-w-6xl px-6 pb-16 pt-16 text-center sm:pt-24">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo-512.png" alt="Nexora Tutors" width={96} height={96} className="mx-auto mb-5 size-24 rounded-3xl shadow-lg" />
        <div className="mx-auto mb-5 inline-flex items-center gap-2 rounded-full border bg-muted/50 px-3 py-1 text-xs font-medium text-muted-foreground">Nexora Tutors · Where Tutors Meet Learners.</div>
        <h1 className="mx-auto max-w-3xl text-4xl font-semibold tracking-tight sm:text-6xl">Find your tutor. Learn online.</h1>
        <p className="mx-auto mt-5 max-w-2xl text-lg text-muted-foreground">Students try 3 demo classes with matching teachers, then learn every week with the one they choose. Teachers get matched students, live online classes and ₹100 for every class.</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Button asChild size="lg"><Link href="/signup/teacher">Start teaching <ArrowRight /></Link></Button>
          <Button asChild size="lg" variant="outline"><Link href="/signup/student">Find a tutor</Link></Button>
        </div>
      </section>
      <section className="mx-auto grid max-w-6xl gap-4 px-6 pb-20 sm:grid-cols-2 lg:grid-cols-3">
        {features.map((f) => (
          <div key={f.title} className="rounded-xl border bg-card p-6 shadow-card">
            <f.icon className="size-5 text-primary" />
            <h3 className="mt-4 font-semibold">{f.title}</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{f.text}</p>
          </div>
        ))}
      </section>
      <section className="mx-auto max-w-3xl px-6 pb-24">
        <h2 className="text-center text-2xl font-semibold">Teacher plans</h2>
        <p className="mb-8 mt-2 text-center text-sm text-muted-foreground">One plan, paid monthly or yearly. Students always pay ₹{MARKET.classPrice / 100} per class they join.</p>
        <PlanCards action={(k) => <Button asChild className="w-full" variant={k === "YEARLY" ? "default" : "outline"}><Link href={`/signup/teacher?plan=${k}`}>Choose {k === "YEARLY" ? "yearly" : "monthly"}</Link></Button>} />
      </section>
      <footer className="border-t py-8 text-center text-xs text-muted-foreground">
        © {new Date().getFullYear()} Nexora Tutors · <Link href="/pricing" className="hover:underline">Pricing</Link> · <Link href="/affiliates" className="hover:underline">Affiliate programme</Link>
      </footer>
    </div>
  );
}
