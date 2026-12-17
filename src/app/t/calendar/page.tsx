import { getTeacherPage } from "@/server/marketplace/pages";
import { calendarFor, monthRange, upcomingFor } from "@/server/marketplace/sessions";
import { PageHeader } from "@/components/app/page";
import { ClassCalendar } from "@/components/market/calendar";

export const metadata = { title: "Calendar" };

export default async function TeacherCalendar({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const { auth } = await getTeacherPage();
  const { month, from, to } = monthRange((await searchParams).m);
  const [sessions, upcoming] = await Promise.all([calendarFor(auth.actor, "TEACHER", from, to), upcomingFor(auth.actor, "TEACHER")]);
  return (
    <>
      <PageHeader title="Calendar" description="Your demo classes and weekly classes. Press Start class (from 1 hour before) to open your Zoom link or the video room." />
      <ClassCalendar month={month} sessions={sessions} upcoming={upcoming} viewer="TEACHER" basePath="/t/calendar" />
    </>
  );
}
