import Link from "next/link";
import { notFound } from "next/navigation";
import { BookOpen, Clock, GraduationCap, School, Users } from "lucide-react";
import { PublicHeader } from "@/components/market/public-header";
import { Badge } from "@/components/ui/badge";
import { publicTeacher } from "@/server/marketplace/tutoring";
import { AppError } from "@/server/errors";
import { formatMoney } from "@/lib/utils";
import { WEEKDAYS, WEEKDAY_LONG, gradeRange, slotLabel } from "@/lib/tutoring";

export const dynamic = "force-dynamic";

async function load(slug: string) {
  try { return await publicTeacher(slug); } catch (e) { if (e instanceof AppError) notFound(); throw e; }
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const t = await load((await params).slug);
  return { title: t.displayName };
}

export default async function TeacherPage({ params }: { params: Promise<{ slug: string }> }) {
  const t = await load((await params).slug);
  const byDay = WEEKDAYS.map((d) => ({ d, hours: t.slots.filter((s) => s.weekday === d).map((s) => s.startHour) })).filter((x) => x.hours.length);
  return (
    <div className="min-h-screen bg-background">
      <PublicHeader />
      <main className="mx-auto grid max-w-5xl gap-8 px-4 py-10 sm:px-6 lg:grid-cols-[1fr_300px]">
        <article>
          <Link href="/classes" className="text-sm text-muted-foreground hover:text-foreground">← All classes</Link>
          <h1 className="mt-4 text-3xl font-semibold tracking-tight">{t.displayName}</h1>
          {t.headline && <p className="mt-2 text-lg text-muted-foreground">{t.headline}</p>}
          {t.bio && <div className="mt-6 whitespace-pre-wrap leading-relaxed">{t.bio}</div>}
          <section className="mt-10">
            <h2 className="flex items-center gap-2 text-lg font-semibold"><Clock className="size-4 text-primary" /> Available times (IST)</h2>
            {byDay.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">This teacher hasn&apos;t added time slots yet.</p> : (
              <ul className="mt-3 divide-y rounded-xl border bg-card">
                {byDay.map(({ d, hours }) => (
                  <li key={d} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                    <span className="w-24 text-sm font-medium">{WEEKDAY_LONG[d]}</span>
                    <span className="flex flex-wrap gap-1.5">{hours.map((h) => <Badge key={h} tone="blue">{slotLabel(h)}</Badge>)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          {t.posts.length > 0 && (
            <section className="mt-10">
              <h2 className="text-lg font-semibold">Classes</h2>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {t.posts.map((p) => (
                  <Link key={p.id} href={`/classes/${p.id}`} className="rounded-xl border bg-card p-4 transition-shadow hover:shadow-md">
                    {p.subject && <Badge>{p.subject}</Badge>}
                    <div className="mt-2 font-medium">{p.title}</div>
                    {p.summary && <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{p.summary}</p>}
                    <div className="mt-2 text-sm font-medium">{formatMoney(p.price)}</div>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </article>
        <aside className="flex flex-col gap-4 lg:sticky lg:top-6 lg:self-start">
          <div className="rounded-xl border bg-card p-5">
            <ul className="flex flex-col gap-4 text-sm">
              <li>
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground"><BookOpen className="size-3.5" /> Subjects</div>
                <div className="mt-1.5 flex flex-wrap gap-1.5">{t.subjects.length ? t.subjects.map((s) => <Badge key={s}>{s}</Badge>) : <span className="text-muted-foreground">Not added yet</span>}</div>
              </li>
              <li>
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground"><GraduationCap className="size-3.5" /> Classes</div>
                <div className="mt-1.5">{t.grades.length ? gradeRange(t.grades) : <span className="text-muted-foreground">Not added yet</span>}</div>
              </li>
              <li>
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground"><School className="size-3.5" /> Boards</div>
                <div className="mt-1.5 flex flex-wrap gap-1.5">{t.boards.length ? t.boards.map((b) => <Badge key={b} tone="blue">{b}</Badge>) : <span className="text-muted-foreground">Not added yet</span>}</div>
              </li>
              <li>
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground"><Users className="size-3.5" /> Batch size</div>
                <div className="mt-1.5">{t.batchSize ? `Up to ${t.batchSize} student${t.batchSize === 1 ? "" : "s"} per batch` : <span className="text-muted-foreground">Not added yet</span>}</div>
              </li>
            </ul>
          </div>
        </aside>
      </main>
    </div>
  );
}
