import { getTeacherPage } from "@/server/marketplace/pages";
import { PageHeader, Section } from "@/components/app/page";
import { TeacherProfileForm } from "@/components/market/teacher-forms";

export const metadata = { title: "Profile" };

export default async function ProfilePage() {
  const { teacher } = await getTeacherPage();
  return (
    <>
      <PageHeader title="Public profile" description="Shown to students on every class you post." />
      <Section className="max-w-2xl">
        <TeacherProfileForm initial={{ displayName: teacher.displayName, headline: teacher.headline ?? "", bio: teacher.bio ?? "", subjects: teacher.subjects.join(", ") }} />
      </Section>
    </>
  );
}
