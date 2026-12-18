import { PageHeader } from "@/components/app/page";
import { RecordingsList } from "@/components/market/recordings";
import { getLearnerPage } from "@/server/marketplace/pages";

export const metadata = { title: "Recordings" };
export const dynamic = "force-dynamic";

export default async function StudentRecordings() {
  const { auth } = await getLearnerPage();
  return (<><PageHeader title="Recordings" description="Watch your demo classes and classes again." /><RecordingsList viewer={{ userId: auth.user.id, as: "STUDENT" }} /></>);
}
