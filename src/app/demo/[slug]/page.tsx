import Link from "next/link";
import { notFound } from "next/navigation";
import { getPublicOrg } from "@/server/queries/public";
import { DemoWizard } from "@/components/public/demo-wizard";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const d = await getPublicOrg(slug);
  return { title: d ? `Book a demo — ${d.org.name}` : "Not found" };
}

export default async function DemoPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ service?: string; batch?: string }> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const data = await getPublicOrg(slug);
  if (!data || !data.org.demoEnabled) notFound();
  const services = data.services
    .filter((s) => s.demoAvailable)
    .map((s) => ({ ...s, batches: s.batches.filter((b) => b.demoAvailable && b.seatsLeft > 0).map((b) => ({ ...b, startDate: b.startDate.toISOString(), endDate: b.endDate?.toISOString() ?? null })) }))
    .filter((s) => s.batches.length);
  return (
    <div className="min-h-screen bg-muted/30">
      <header className="border-b bg-background">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between px-5">
          <Link href={`/organisation/${slug}`} className="flex items-center gap-2 font-semibold">
            <span className="flex size-7 items-center justify-center rounded-md bg-primary text-xs font-bold text-primary-foreground">{data.org.name[0]}</span>
            {data.org.name}
          </Link>
          <span className="text-xs text-muted-foreground">Free demo class</span>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-5 py-8">
        <h1 className="text-2xl font-semibold">Book a free demo class</h1>
        <p className="mt-1 text-sm text-muted-foreground">Pick a course and batch, choose a class to sit in on, and we&apos;ll confirm by email or phone.</p>
        <DemoWizard slug={slug} tz={data.org.timezone} services={services} initialService={sp.service} initialBatch={sp.batch} />
      </main>
    </div>
  );
}
