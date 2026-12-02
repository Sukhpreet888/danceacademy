import Link from "next/link";
import { notFound } from "next/navigation";
import { getLearnerPage } from "@/server/marketplace/pages";
import { chatMessages, quickQuestions } from "@/server/marketplace/service";
import { aiConfigured } from "@/server/marketplace/ai";
import { PageHeader } from "@/components/app/page";
import { ChatPanel } from "@/components/market/chat";

export default async function LearnerChat({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { auth } = await getLearnerPage();
  const r = await chatMessages(auth.actor, id).catch(() => null);
  if (!r || r.role !== "STUDENT") notFound();
  return (
    <>
      <PageHeader title={r.chat.post.title} description={<>with {r.chat.post.teacher.displayName} · <Link href={`/classes/${r.chat.postId}`} className="text-primary hover:underline">View class</Link></>} back={{ href: "/learn", label: "My classes" }} />
      <ChatPanel aiReady={aiConfigured()} questions={quickQuestions(r.chat.post).map(({ id, q }) => ({ id, q }))} chatId={id} viewer="STUDENT" aiEnabled={r.chat.aiEnabled} canEnableAi={false} teacherName={r.chat.post.teacher.displayName} studentName={auth.user.name}
        initial={r.messages.map((m) => ({ id: m.id, role: m.role, body: m.body, at: m.createdAt.toISOString() }))} />
    </>
  );
}
