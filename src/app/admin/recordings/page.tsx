import { PageHeader } from "@/components/app/page";
import { RecordingsList } from "@/components/market/recordings";
import { requireSuperAdmin } from "@/server/web/session";

export const metadata = { title: "Recordings" };
export const dynamic = "force-dynamic";

export default async function AdminRecordings() {
  const auth = await requireSuperAdmin();
  return (<><PageHeader title="Recordings" description="Every recorded demo and class from the last 4 months." /><RecordingsList viewer={{ userId: auth.user.id, as: "ADMIN" }} /></>);
}
