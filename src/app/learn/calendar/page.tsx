import { getLearnerPage } from "@/server/marketplace/pages";
import { calendarFor, monthRange, upcomingFor } from "@/server/marketplace/sessions";
import { PageHeader } from "@/components/app/page";
import { ClassCalendar } from "@/components/market/calendar";

export const metadata = { title: "Calendar" };

export default async function LearnerCalendar({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const { auth } = await getLearnerPage();
  const { month, from, to } = monthRange((await searchParams).m);
  const [sessions, upcoming] = await Promise.all([calendarFor(auth.actor, "STUDENT", from, to), upcomingFor(auth.actor, "STUDENT")]);
  return (
    <>
      <PageHeader title="Calendar" description="Your demo classes, weekly classes and the classes you've joined. Join opens 5 minutes before demo and weekly classes (15 minutes for other classes) and takes you to your teacher's class link." />
      <ClassCalendar month={month} sessions={sessions} upcoming={upcoming} viewer="STUDENT" basePath="/learn/calendar" />
    </>
  );
}
