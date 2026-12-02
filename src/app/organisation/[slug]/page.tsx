import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarDays, Clock, Globe, Mail, MapPin, Phone, User, Wifi, Building } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { getPublicOrg } from "@/server/queries/public";
import { fmtDay, fmtDays, fmtHHmm, formatMoney, humanize } from "@/lib/utils";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const data = await getPublicOrg(slug);
  return data ? { title: data.org.name, description: data.org.tagline ?? data.org.description?.slice(0, 150) } : { title: "Not found" };
}

export default async function OrgPublicPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const data = await getPublicOrg(slug);
  if (!data) notFound();
  const { org, services } = data;
  return (
    <div className="min-h-screen bg-muted/30">
      <div className="relative bg-gradient-to-br from-indigo-600 via-violet-600 to-fuchsia-600 text-white">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_10%,rgba(255,255,255,0.2),transparent_50%)]" />
        <div className="relative mx-auto max-w-5xl px-5 pb-16 pt-10 sm:pt-14">
          <div className="flex items-center gap-4">
            {org.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={org.logoUrl} alt="" className="size-16 rounded-2xl bg-white object-cover shadow-lg" />
            ) : (
              <div className="flex size-16 items-center justify-center rounded-2xl bg-white/15 text-2xl font-bold backdrop-blur">{org.name[0]}</div>
            )}
            <div>
              <h1 className="text-2xl font-semibold sm:text-3xl">{org.name}</h1>
              {org.city && <div className="mt-1 flex items-center gap-1 text-sm text-white/80"><MapPin className="size-3.5" /> {org.city}</div>}
            </div>
          </div>
          {org.tagline && <p className="mt-5 max-w-2xl text-lg text-white/90">{org.tagline}</p>}
          <div className="mt-6 flex flex-wrap gap-3">
            {org.demoEnabled && <Button asChild size="lg" className="bg-white text-indigo-700 hover:bg-white/90"><Link href={`/demo/${org.slug}`}>Book a free demo class</Link></Button>}
            <Button asChild size="lg" variant="outline" className="border-white/40 bg-transparent text-white hover:bg-white/10"><Link href={`/login/${org.slug}`}>Student login</Link></Button>
            {org.phone && <Button asChild size="lg" variant="outline" className="border-white/40 bg-transparent text-white hover:bg-white/10"><a href={`tel:${org.phone}`}><Phone /> Call us</a></Button>}
          </div>
          <div className="mt-5 flex flex-wrap gap-2 text-xs">
            {org.offersOffline && <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1"><Building className="size-3" /> In-person classes</span>}
            {org.offersOnline && <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1"><Wifi className="size-3" /> Live online classes</span>}
          </div>
        </div>
      </div>
      <div className="mx-auto -mt-8 grid max-w-5xl gap-6 px-5 pb-20 lg:grid-cols-[1fr_300px]">
        <div className="flex flex-col gap-5">
          {org.description && <div className="rounded-xl border bg-card p-6 shadow-card"><h2 className="font-semibold">About us</h2><p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-muted-foreground">{org.description}</p></div>}
          <h2 className="mt-2 text-lg font-semibold">Courses & batches</h2>
          {services.length === 0 && <div className="rounded-xl border bg-card p-6 text-sm text-muted-foreground">New courses are coming soon.</div>}
          {services.map((s) => (
            <div key={s.id} className="overflow-hidden rounded-xl border bg-card shadow-card">
              <div className="flex flex-col sm:flex-row">
                {s.imageUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={s.imageUrl} alt="" className="h-40 w-full object-cover sm:h-auto sm:w-48" />
                )}
                <div className="flex-1 p-5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-semibold">{s.name}</h3>
                    {s.category && <Badge tone="indigo">{s.category}</Badge>}
                  </div>
                  {s.description && <p className="mt-1.5 text-sm text-muted-foreground">{s.description}</p>}
                  <div className="mt-3 flex flex-wrap gap-4 text-xs text-muted-foreground">
                    {s.durationValue && <span className="flex items-center gap-1"><Clock className="size-3.5" /> {s.durationValue} {humanize(s.durationUnit ?? "")}</span>}
                    {s.priceFrom != null && <span>From <b className="text-foreground">{formatMoney(s.priceFrom)}</b>{s.pricingNote ? ` · ${s.pricingNote}` : ""}</span>}
                  </div>
                </div>
              </div>
              {s.batches.length > 0 && (
                <div className="divide-y border-t">
                  {s.batches.map((b) => (
                    <div key={b.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
                      <div className="flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium">{b.name}</span>
                          <Badge tone={b.status === "ACTIVE" ? "green" : "blue"}>{b.status === "ACTIVE" ? "Ongoing" : `Starts ${fmtDay(b.startDate, "d MMM")}`}</Badge>
                          <Badge tone="gray">{humanize(b.deliveryMode)}</Badge>
                        </div>
                        <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                          {b.schedules.map((x, i) => <span key={i} className="flex items-center gap-1"><CalendarDays className="size-3.5" /> {fmtDays(x.daysOfWeek)} · {fmtHHmm(x.startTime)}–{fmtHHmm(x.endTime)}</span>)}
                          {b.instructor && <span className="flex items-center gap-1"><User className="size-3.5" /> {b.instructor}</span>}
                          {b.location && <span className="flex items-center gap-1"><MapPin className="size-3.5" /> {b.location}</span>}
                        </div>
                      </div>
                      <div className="flex items-center gap-3 sm:flex-col sm:items-end">
                        <div className="text-sm font-semibold">{formatMoney(b.fee)}</div>
                        <div className={b.seatsLeft <= 3 ? "text-xs font-medium text-amber-600" : "text-xs text-muted-foreground"}>{b.seatsLeft === 0 ? "Batch full" : `${b.seatsLeft} seats left`}</div>
                        {b.demoAvailable && org.demoEnabled && b.seatsLeft > 0 && <Button asChild size="sm" variant="outline"><Link href={`/demo/${org.slug}?service=${s.id}&batch=${b.id}`}>Book demo</Link></Button>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
        <aside className="flex flex-col gap-4 lg:sticky lg:top-6 lg:self-start">
          <div className="rounded-xl border bg-card p-5 shadow-card">
            <h2 className="font-semibold">Contact</h2>
            <ul className="mt-3 flex flex-col gap-2.5 text-sm">
              {org.address && <li className="flex gap-2"><MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" />{org.address}</li>}
              {org.phone && <li className="flex gap-2"><Phone className="mt-0.5 size-4 shrink-0 text-muted-foreground" /><a href={`tel:${org.phone}`} className="hover:underline">{org.phone}</a></li>}
              {org.email && <li className="flex gap-2"><Mail className="mt-0.5 size-4 shrink-0 text-muted-foreground" /><a href={`mailto:${org.email}`} className="break-all hover:underline">{org.email}</a></li>}
              {org.website && <li className="flex gap-2"><Globe className="mt-0.5 size-4 shrink-0 text-muted-foreground" /><a href={org.website} className="break-all hover:underline" rel="noopener noreferrer" target="_blank">{org.website.replace(/^https?:\/\//, "")}</a></li>}
            </ul>
          </div>
          {org.demoEnabled && (
            <div className="rounded-xl border bg-gradient-to-br from-indigo-50 to-violet-50 p-5 dark:from-indigo-500/10 dark:to-violet-500/10">
              <div className="font-semibold">Not sure which batch?</div>
              <p className="mt-1 text-sm text-muted-foreground">Sit in on a real class for free before you enrol.</p>
              <Button asChild className="mt-3 w-full"><Link href={`/demo/${org.slug}`}>Book a free demo</Link></Button>
            </div>
          )}
          <div className="text-center text-xs text-muted-foreground">Powered by <Link href="/" className="font-medium hover:underline">Batchwise</Link></div>
        </aside>
      </div>
    </div>
  );
}
