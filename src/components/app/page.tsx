import Link from "next/link";
import { ChevronLeft, ChevronRight, Inbox } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { cn, humanize, statusTone } from "@/lib/utils";

export function PageHeader({ title, description, actions, back }: { title: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode; back?: { href: string; label: string } }) {
  return (
    <div className="mb-6 flex flex-col gap-3">
      {back && (
        <Link href={back.href} className="inline-flex w-fit items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground">
          <ChevronLeft className="size-3.5" /> {back.label}
        </Link>
      )}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold leading-tight tracking-tight">{title}</h1>
          {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2 no-print">{actions}</div>}
      </div>
    </div>
  );
}

export function StatCard({ label, value, hint, tone, href, icon }: { label: string; value: React.ReactNode; hint?: React.ReactNode; tone?: "default" | "green" | "red" | "amber" | "blue"; href?: string; icon?: React.ReactNode }) {
  const body = (
    <Card className={cn("p-4 transition-shadow", href && "hover:shadow-md")}>
      <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
        <span>{label}</span>
        {icon && <span className="text-muted-foreground/70 [&_svg]:size-4">{icon}</span>}
      </div>
      <div className={cn("mt-2 text-2xl font-semibold tabular-nums tracking-tight", tone === "green" && "text-emerald-600 dark:text-emerald-400", tone === "red" && "text-red-600 dark:text-red-400", tone === "amber" && "text-amber-600 dark:text-amber-400", tone === "blue" && "text-blue-600 dark:text-blue-400")}>{value}</div>
      {hint && <div className="mt-1 text-xs text-muted-foreground">{hint}</div>}
    </Card>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  return <Badge tone={statusTone(status)} dot>{label ?? humanize(status)}</Badge>;
}

export function EmptyState({ title, description, action, icon }: { title: string; description?: string; action?: React.ReactNode; icon?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-14 text-center">
      <div className="mb-1 flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground [&_svg]:size-5">{icon ?? <Inbox />}</div>
      <div className="text-sm font-medium">{title}</div>
      {description && <div className="max-w-sm text-sm text-muted-foreground">{description}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function Section({ title, description, actions, children, className, flush }: { title?: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode; className?: string; flush?: boolean }) {
  return (
    <Card className={cn("overflow-hidden", className)}>
      {(title || actions) && (
        <div className="flex items-center justify-between gap-3 px-5 pb-3 pt-4">
          <div className="min-w-0">
            {title && <h2 className="text-[17px] font-semibold tracking-tight">{title}</h2>}
            {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={flush ? "" : "px-5 pb-5"}>{children}</div>
    </Card>
  );
}

export function Pagination({ page, pageSize, total, href }: { page: number; pageSize: number; total: number; href: (p: number) => string }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return <div className="border-t px-4 py-2.5 text-xs text-muted-foreground">{total} result{total === 1 ? "" : "s"}</div>;
  return (
    <div className="flex items-center justify-between border-t px-4 py-2.5 text-xs text-muted-foreground">
      <span>{(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total}</span>
      <div className="flex gap-1">
        <Link aria-disabled={page <= 1} href={href(Math.max(1, page - 1))} className={cn("inline-flex h-7 items-center rounded-md border px-2 hover:bg-accent", page <= 1 && "pointer-events-none opacity-40")}><ChevronLeft className="size-3.5" /></Link>
        <span className="inline-flex h-7 items-center px-2">Page {page} / {pages}</span>
        <Link aria-disabled={page >= pages} href={href(Math.min(pages, page + 1))} className={cn("inline-flex h-7 items-center rounded-md border px-2 hover:bg-accent", page >= pages && "pointer-events-none opacity-40")}><ChevronRight className="size-3.5" /></Link>
      </div>
    </div>
  );
}

export function KV({ items, cols = 2 }: { items: [string, React.ReactNode][]; cols?: 1 | 2 | 3 }) {
  return (
    <dl className={cn("grid gap-x-6 gap-y-3 text-sm", cols === 2 && "sm:grid-cols-2", cols === 3 && "sm:grid-cols-3")}>
      {items.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="text-xs text-muted-foreground">{k}</dt>
          <dd className="mt-0.5 break-words font-medium">{v ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Meter({ value, max, className }: { value: number; max: number; className?: string }) {
  const p = max ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-muted", className)}>
      <div className={cn("h-full rounded-full", p >= 100 ? "bg-red-500" : p >= 80 ? "bg-amber-500" : "bg-primary")} style={{ width: `${p}%` }} />
    </div>
  );
}

export function TabLinks({ tabs, current, base }: { tabs: { key: string; label: string; count?: number }[]; current: string; base: string }) {
  const sep = base.includes("?") ? "&" : "?";
  return (
    <div className="mb-5 flex gap-1 overflow-x-auto border-b no-print">
      {tabs.map((t) => (
        <Link key={t.key} href={`${base}${sep}tab=${t.key}`} scroll={false} className={cn("-mb-px whitespace-nowrap border-b-2 px-3 pb-2.5 pt-1 text-sm font-medium transition-colors", current === t.key ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>
          {t.label}{t.count != null && <span className="ml-1.5 rounded-full bg-muted px-1.5 text-[11px] text-muted-foreground">{t.count}</span>}
        </Link>
      ))}
    </div>
  );
}
