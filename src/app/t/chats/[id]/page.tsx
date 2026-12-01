import { notFound } from "next/navigation";
import { getTeacherPage, userNames } from "@/server/marketplace/pages";
import { chatMessages } from "@/server/marketplace/service";
import { aiConfigured } from "@/server/marketplace/ai";
import { PageHeader } from "@/components/app/page";
import { ChatPanel } from "@/components/market/chat";

export default async function TeacherChat({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { auth, teacher } = await getTeacherPage();
  const r = await chatMessages(auth.actor, id).catch(() => null);
  if (!r || r.role !== "TEACHER") notFound();
  const names = await userNames([r.chat.studentUserId]);
  const student = names.get(r.chat.studentUserId) ?? "Student";
  return (
    <>
      <PageHeader title={student} description={r.chat.post.title} back={{ href: "/t/chats", label: "All chats" }} />
      <ChatPanel aiReady={aiConfigured()} chatId={id} viewer="TEACHER" aiEnabled={r.chat.aiEnabled} canEnableAi={r.chat.countsTowardQuota} teacherName={teacher.displayName} studentName={student}
        initial={r.messages.map((m) => ({ id: m.id, role: m.role, body: m.body, at: m.createdAt.toISOString() }))} />
    </>
  );
}
