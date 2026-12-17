import { getTeacherPage } from "@/server/marketplace/pages";
import { calendarFor, monthRange, upcomingFor } from "@/server/marketplace/sessions";
import { PageHeader } from "@/components/app/page";
import { ClassCalendar, ScheduleButton } from "@/components/market/calendar";

export const metadata = { title: "Calendar" };

export default async function TeacherCalendar({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const { auth, teacher, db } = await getTeacherPage();
  const { month, from, to } = monthRange((await searchParams).m);
  const [sessions, upcoming, posts] = await Promise.all([
    calendarFor(auth.actor, "TEACHER", from, to),
    upcomingFor(auth.actor, "TEACHER"),
    db((tx) => tx.marketPost.findMany({ where: { teacherId: teacher.id, status: { not: "ARCHIVED" } }, select: { id: true, title: true }, orderBy: { createdAt: "desc" } })),
  ]);
  return (
    <>
      <PageHeader title="Calendar" description="Your demo classes, weekly classes and class sessions. Press Start class (from 1 hour before) to open your Zoom link or the video room." actions={<ScheduleButton posts={posts} />} />
      <ClassCalendar month={month} sessions={sessions} upcoming={upcoming} viewer="TEACHER" basePath="/t/calendar" />
    </>
  );
}
