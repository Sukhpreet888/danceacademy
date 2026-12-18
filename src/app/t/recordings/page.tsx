import { PageHeader } from "@/components/app/page";
import { RecordingsList } from "@/components/market/recordings";
import { getTeacherPage } from "@/server/marketplace/pages";

export const metadata = { title: "Recordings" };
export const dynamic = "force-dynamic";

export default async function TeacherRecordings() {
  const { auth } = await getTeacherPage();
  return (<><PageHeader title="Recordings" description="Recordings of your demo classes and classes." /><RecordingsList viewer={{ userId: auth.user.id, as: "TEACHER" }} /></>);
}
