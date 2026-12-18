import Link from "next/link";
import { getTeacherPage } from "@/server/marketplace/pages";
import { PageHeader, Section } from "@/components/app/page";
import { AvailabilityGrid, MeetingLinkForm, SlotLinks, TeacherProfileForm, TeachingForm } from "@/components/market/teacher-forms";
import { profileGaps, subjectList, teacherSlotLinks, teacherSlots } from "@/server/marketplace/tutoring";
import { videoEnabled } from "@/server/video/daily";

export const metadata = { title: "Profile" };

export default async function ProfilePage() {
  const { teacher } = await getTeacherPage();
  const [subjects, slots, slotLinks] = await Promise.all([subjectList(), teacherSlots(teacher.id), teacherSlotLinks(teacher.id)]);
  // Keep subjects saved before the platform list existed, so they aren't silently dropped.
  const subjectOptions = [...subjects, ...teacher.subjects.filter((s) => !subjects.includes(s))];
  const gaps = profileGaps(teacher, slots.length);
  return (
    <>
      <PageHeader title="Public profile" description={<>Students see this on your <Link href={`/teachers/${teacher.slug}`} className="text-primary hover:underline">teacher page</Link> and on every class you post.</>} />
      {gaps.length > 0 && (
        <div className="mb-4 max-w-3xl rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          <b>Finish your profile so students can find you:</b> add your {gaps.join(", ")}.
        </div>
      )}
      <div className="flex max-w-3xl flex-col gap-6">
        <Section title="About you">
          <TeacherProfileForm initial={{ displayName: teacher.displayName, headline: teacher.headline ?? "", bio: teacher.bio ?? "" }} />
        </Section>
        <Section title="What you teach" description="Subjects, classes, school boards and how many students fit in one batch.">
          <TeachingForm initial={{ subjects: teacher.subjects, boards: teacher.boards, grades: teacher.grades, batchSize: teacher.batchSize }} subjectOptions={subjectOptions} />
        </Section>
        {videoEnabled() ? (
          <Section title="Your class room" description="All your demo classes and classes run in the Nexora class room: press Join or Start class. Every class is recorded and ends by itself at the end time (demos 45 minutes, classes 60 minutes).">
            <p className="text-sm text-muted-foreground">Nothing to set up. Recordings are under Recordings in the menu.</p>
          </Section>
        ) : (
          <Section title="Your class link" description="Add your Zoom meeting link once. It's used for all your demo classes and classes.">
            <MeetingLinkForm initial={teacher.meetingUrl} />
          </Section>
        )}
        <Section title="When you're available" description="Tick the 1-hour slots you can teach every week (Indian time). Students pick a time slot and are shown teachers free at that time.">
          <AvailabilityGrid initial={slots} />
        </Section>
        <Section title="Meeting link for each time slot" description="Optional. Paste a meeting link (Zoom, Google Meet…) for a day and time: Join for every demo and class in that slot opens it, instead of the default room. Save each one. Empty = default room.">
          <SlotLinks slots={slotLinks} />
        </Section>
      </div>
    </>
  );
}
