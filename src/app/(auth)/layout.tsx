import Link from "next/link";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="flex flex-col px-6 py-8 sm:px-12">
        <Link href="/" className="flex items-center gap-2 text-sm font-semibold">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="" width={28} height={28} className="size-7 rounded-md" />
          Nexora Tutors
        </Link>
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-10">{children}</div>
      </div>
      <div className="relative hidden overflow-hidden bg-gradient-to-br from-indigo-600 via-violet-600 to-fuchsia-600 lg:block">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(255,255,255,0.18),transparent_45%)]" />
        <div className="relative flex h-full flex-col justify-end p-12 text-white">
          <div className="mb-6 text-4xl font-semibold tracking-tight">Where Tutors Meet Learners.</div>
          <blockquote className="max-w-md text-xl font-medium leading-snug text-white/90">
            Students try 3 demo classes with matching teachers, then learn Monday to Friday with the one they choose.
          </blockquote>
          <div className="mt-4 text-sm text-white/80">₹200/month or ₹2,000/year for teachers · free for students to sign up</div>
        </div>
      </div>
    </div>
  );
}
