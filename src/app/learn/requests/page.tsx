import Link from "next/link";
import { ClipboardList } from "lucide-react";
import { getLearnerPage } from "@/server/marketplace/pages";
import { myRequests } from "@/server/marketplace/requests";
import { EmptyState, PageHeader } from "@/components/app/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { RequestEditor, RequestStatusButton } from "@/components/market/requests";
import { fmtDate, formatMoney, humanize } from "@/lib/utils";

export const metadata = { title: "My requirements" };

export default async function MyRequirements({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  const { auth } = await getLearnerPage();
  const isNew = (await searchParams).new === "1";
  const list = await myRequests(auth.actor);
  return (
    <>
      <PageHeader title="My requirements" description="Tell teachers what you're looking for. They reply with a class that fits — you'll get a notification." actions={<RequestEditor autoOpen={isNew} />} />
      {list.length === 0 ? (
        <EmptyState icon={<ClipboardList />} title="No requirements yet" description="Can't find the right class? Post what you need and teachers will reach out." action={<RequestEditor />} />
      ) : (
        <div className="flex flex-col gap-4">
          {list.map((r) => (
            <div key={r.id} className="rounded-xl border bg-card p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-semibold">{r.title}</h2>
                    <Badge tone={r.status === "OPEN" ? "green" : "gray"}>{r.status === "OPEN" ? "Open" : "Closed"}</Badge>
                  </div>
                  <div className="mt-0.5 text-xs text-muted-foreground">
                    Posted {fmtDate(r.createdAt)}{r.subject ? ` · ${r.subject}` : ""}{r.mode ? ` · ${r.mode === "EITHER" ? "Online or in person" : humanize(r.mode)}` : ""}{r.location ? ` · ${r.location}` : ""}
                  </div>
                </div>
                <div className="flex gap-1">{r.status === "OPEN" && <RequestEditor request={r} />}<RequestStatusButton id={r.id} status={r.status} /></div>
              </div>
              <p className="mt-3 whitespace-pre-wrap text-sm">{r.details}</p>
              {(r.schedule || r.budget) && <p className="mt-2 text-sm text-muted-foreground">{[r.schedule && `When: ${r.schedule}`, r.budget && `Budget: ${r.budget}`].filter(Boolean).join(" · ")}</p>}
              <div className="mt-4 border-t pt-3">
                <div className="mb-2 text-sm font-medium">{r.responses.length ? `${r.responses.length} teacher${r.responses.length === 1 ? "" : "s"} replied` : "No replies yet"}</div>
                <div className="flex flex-col gap-2">
                  {r.responses.map((x) => (
                    <div key={x.id} className="rounded-lg bg-muted/40 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-sm"><span className="font-medium">{x.post.teacher.displayName}</span>{x.post.teacher.headline && <span className="text-muted-foreground"> · {x.post.teacher.headline}</span>}</div>
                        {x.post.status === "PUBLISHED" && <Button asChild size="sm"><Link href={`/classes/${x.post.id}`}>View class — {formatMoney(x.post.price)}</Link></Button>}
                      </div>
                      <p className="mt-1 whitespace-pre-wrap text-sm">{x.message}</p>
                      <div className="mt-1 text-xs text-muted-foreground">Suggested class: {x.post.title}{x.post.status !== "PUBLISHED" ? " (no longer available)" : ""}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
