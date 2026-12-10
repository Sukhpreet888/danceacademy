import Link from "next/link";
import { ArrowRight, Bot, MessagesSquare, Wallet, Handshake, Megaphone, GraduationCap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PublicHeader } from "@/components/market/public-header";
import { PlanCards } from "@/components/market/plan-cards";
import { MARKET } from "@/lib/marketplace";

const features = [
  { icon: Megaphone, title: "Post a class in minutes", text: "Describe what you teach, when and where. Students find it on the classes page." },
  { icon: Bot, title: "An assistant that knows your class", text: "Students ask questions any time; the AI assistant answers from your post, and you can step in whenever you like." },
  { icon: MessagesSquare, title: "Talk to students directly", text: "Every question lands in your inbox. Reply yourself or let the assistant handle the routine ones." },
  { icon: Wallet, title: `Earn ₹${MARKET.teacherShare / 100} per student`, text: `Students pay ₹${MARKET.classPrice / 100} to join a class. You keep ₹${MARKET.teacherShare / 100}; ₹${MARKET.platformShare / 100} is the platform fee.` },
  { icon: GraduationCap, title: "For students: ask before you join", text: "Browse classes, ask the teacher or the assistant anything, then join with one click." },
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
        <h1 className="mx-auto max-w-3xl text-4xl font-semibold tracking-tight sm:text-6xl">Post your class. Let students ask anything. Get paid.</h1>
        <p className="mx-auto mt-5 max-w-2xl text-lg text-muted-foreground">Nexora Tutors gives every teacher a class page, an AI assistant that answers student questions, and a simple way to earn from every student who joins.</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Button asChild size="lg"><Link href="/signup/teacher">Start teaching <ArrowRight /></Link></Button>
          <Button asChild size="lg" variant="outline"><Link href="/classes">Find a class</Link></Button>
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
