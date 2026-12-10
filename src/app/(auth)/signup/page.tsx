import Link from "next/link";
import { GraduationCap, Presentation, Handshake } from "lucide-react";

export const metadata = { title: "Sign up" };

const options = [
  { href: "/signup/teacher", icon: Presentation, title: "I'm a teacher", text: "Post your classes, let the AI assistant answer student questions, and earn ₹70 for every student who joins. ₹200/month or ₹2,000/year." },
  { href: "/signup/student", icon: GraduationCap, title: "I'm a student", text: "Find classes, ask the teacher or the class assistant anything, and join for ₹100 per class." },
  { href: "/affiliates", icon: Handshake, title: "I want to refer teachers", text: "Become an affiliate and earn 20% of every subscription your referred teachers buy." },
];

export default function Page() {
  return (
    <>
      <h1 className="text-2xl font-semibold">Create your account</h1>
      <p className="mb-6 mt-1 text-sm text-muted-foreground">Choose how you&apos;ll use Nexora Tutors.</p>
      <div className="flex flex-col gap-3">
        {options.map((o) => (
          <Link key={o.href} href={o.href} className="flex gap-3 rounded-xl border p-4 transition-colors hover:border-primary/50 hover:bg-accent">
            <o.icon className="mt-0.5 size-5 shrink-0 text-primary" />
            <div><div className="font-medium">{o.title}</div><p className="text-sm text-muted-foreground">{o.text}</p></div>
          </Link>
        ))}
      </div>
      <p className="mt-6 text-center text-sm text-muted-foreground">Already have an account? <Link href="/login" className="text-primary hover:underline">Sign in</Link></p>
    </>
  );
}
