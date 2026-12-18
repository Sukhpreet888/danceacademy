"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { useTheme } from "next-themes";
import {
  LayoutDashboard, BookOpen, Layers, GraduationCap, Users, CalendarCheck2, CalendarDays, ClipboardCheck, Wallet, Bell, BarChart3, Settings,
  Building2, CreditCard, FileText, Megaphone, ScrollText, ShieldCheck, Menu, X, Moon, Sun, ChevronsUpDown, LogOut, UserRound, Check, Receipt, Sparkles, Package, MessagesSquare, Store, Handshake, Video,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Avatar } from "@/components/ui/avatar";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { logoutAction, markNotificationsReadAction } from "@/server/actions/auth";

const ICONS = { LayoutDashboard, BookOpen, Layers, GraduationCap, Users, CalendarCheck2, CalendarDays, ClipboardCheck, Wallet, Bell, BarChart3, Settings, Building2, CreditCard, FileText, Megaphone, ScrollText, ShieldCheck, UserRound, Receipt, Sparkles, Package, MessagesSquare, Store, Handshake, Video };
export type IconName = keyof typeof ICONS;

export interface NavItem { href: string; label: string; icon: IconName; exact?: boolean; badge?: number }
export interface NavSection { title?: string; items: NavItem[] }
export interface Switchable { label: string; href: string; sub?: string; current?: boolean }
export interface InboxItem { id: string; subject: string | null; body: string; createdAt: string; readAt: string | null }

export function AppShell({
  brand, brandSub, logoUrl, sections, switcher, user, inbox, inboxHref, banner, children,
}: {
  brand: string;
  brandSub?: string;
  logoUrl?: string | null;
  sections: NavSection[];
  switcher: Switchable[];
  user: { name: string; email: string; avatarUrl?: string | null };
  inbox: InboxItem[];
  inboxHref?: string;
  banner?: React.ReactNode;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const nav = (
    <nav className="flex flex-1 flex-col gap-5 overflow-y-auto px-3 py-3">
      {sections.map((s, i) => (
        <div key={i} className="flex flex-col gap-0.5">
          {s.title && <div className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/80">{s.title}</div>}
          {s.items.map((it) => {
            const Icon = ICONS[it.icon];
            const active = it.exact ? pathname === it.href : pathname === it.href || pathname.startsWith(it.href + "/");
            return (
              <Link
                key={it.href}
                href={it.href}
                onClick={() => setOpen(false)}
                className={cn(
                  "group flex h-10 items-center gap-3 rounded-xl px-3 text-[13.5px] font-medium transition-colors",
                  active ? "bg-foreground text-background shadow-sm" : "text-sidebar-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <Icon className={cn("size-[18px] shrink-0", active ? "text-background" : "text-muted-foreground group-hover:text-foreground")} />
                <span className="truncate">{it.label}</span>
                {!!it.badge && <span className={cn("ml-auto rounded-full px-1.5 text-[11px] font-semibold", active ? "bg-background/20 text-background" : "bg-primary/10 text-primary")}>{it.badge}</span>}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
  const side = (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center px-3">
        <Switcher brand={brand} brandSub={brandSub} logoUrl={logoUrl} items={switcher} />
      </div>
      {nav}
      <div className="flex flex-col gap-0.5 px-3 pb-3">
        <Link href="/account" onClick={() => setOpen(false)} className="flex h-10 items-center gap-3 rounded-xl px-3 text-[13.5px] font-medium text-sidebar-foreground hover:bg-muted hover:text-foreground"><Settings className="size-[18px] text-muted-foreground" /> Settings</Link>
        <button type="button" onClick={() => logoutAction()} className="flex h-10 items-center gap-3 rounded-xl px-3 text-left text-[13.5px] font-medium text-sidebar-foreground hover:bg-muted hover:text-foreground"><LogOut className="size-[18px] text-muted-foreground" /> Log out</button>
        <div className="px-3 pt-2 text-[11px] text-muted-foreground"><span className="font-semibold text-foreground/80">Nexora Tutors</span> · v1.0</div>
      </div>
    </div>
  );
  return (
    <div className="min-h-screen bg-canvas">
      <aside className="fixed inset-y-3 left-3 z-30 hidden w-60 overflow-hidden rounded-3xl border border-border/60 bg-card shadow-card lg:block">{side}</aside>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 rounded-r-3xl bg-card shadow-xl animate-in slide-in-from-left">{side}</aside>
        </div>
      )}
      <div className="lg:pl-[16.5rem]">
        {banner}
        <header className="sticky top-0 z-20 flex h-16 items-center gap-2 bg-canvas/85 px-4 backdrop-blur lg:px-6 no-print">
          <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setOpen(!open)} aria-label="Menu">
            {open ? <X /> : <Menu />}
          </Button>
          <div className="flex-1" />
          <ThemeToggle />
          <InboxMenu items={inbox} href={inboxHref} />
          <UserMenu user={user} />
        </header>
        <main className="mx-auto w-full max-w-[1400px] px-4 py-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
}

function Switcher({ brand, brandSub, logoUrl, items }: { brand: string; brandSub?: string; logoUrl?: string | null; items: Switchable[] }) {
  const router = useRouter();
  const trigger = (
    <button className="flex w-full items-center gap-2.5 rounded-xl p-1.5 text-left hover:bg-muted">
      {logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={logoUrl} alt="" className="size-7 rounded-md object-cover" />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src="/logo.png" alt="" width={36} height={36} className="size-9 shrink-0 rounded-xl" />
      )}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-semibold leading-tight">{brand}</span>
        {brandSub && <span className="truncate text-[11px] text-muted-foreground">{brandSub}</span>}
      </span>
      {items.length > 1 && <ChevronsUpDown className="size-3.5 text-muted-foreground" />}
    </button>
  );
  if (items.length <= 1) return trigger;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel>Switch workspace</DropdownMenuLabel>
        {items.map((it) => (
          <DropdownMenuItem key={it.href} onSelect={() => router.push(it.href)}>
            <span className="flex size-6 items-center justify-center rounded bg-muted text-[11px] font-semibold">{it.label[0]}</span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate">{it.label}</span>
              {it.sub && <span className="text-[11px] text-muted-foreground">{it.sub}</span>}
            </span>
            {it.current && <Check className="!text-primary" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <Button variant="ghost" size="icon" aria-label="Toggle theme" onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}>
      <Sun className="hidden dark:block" />
      <Moon className="dark:hidden" />
    </Button>
  );
}

function InboxMenu({ items, href }: { items: InboxItem[]; href?: string }) {
  const router = useRouter();
  const unread = items.filter((i) => !i.readAt).length;
  return (
    <DropdownMenu onOpenChange={(o) => { if (!o && unread) markNotificationsReadAction(items.filter((i) => !i.readAt).map((i) => i.id)).then(() => router.refresh()); }}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Notifications" className="relative">
          <Bell />
          {unread > 0 && <span className="absolute right-1.5 top-1.5 flex size-4 items-center justify-center rounded-full bg-red-500 text-[9px] font-bold text-white">{unread > 9 ? "9+" : unread}</span>}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80 p-0">
        <div className="flex items-center justify-between border-b px-3 py-2">
          <span className="text-sm font-semibold">Notifications</span>
          {href && <Link href={href} className="text-xs text-primary hover:underline">View all</Link>}
        </div>
        <div className="max-h-96 overflow-y-auto">
          {items.length === 0 && <div className="p-6 text-center text-sm text-muted-foreground">You&apos;re all caught up</div>}
          {items.map((n) => (
            <div key={n.id} className={cn("border-b px-3 py-2.5 last:border-0", !n.readAt && "bg-primary/[0.04]")}>
              <div className="flex items-start gap-2">
                {!n.readAt && <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary" />}
                <div className="min-w-0">
                  <div className="truncate text-[13px] font-medium">{n.subject}</div>
                  <div className="line-clamp-2 text-xs text-muted-foreground">{n.body}</div>
                  <div className="mt-1 text-[11px] text-muted-foreground/80">{n.createdAt}</div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function UserMenu({ user }: { user: { name: string; email: string; avatarUrl?: string | null } }) {
  const router = useRouter();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="ml-1 flex items-center gap-2 rounded-full border border-border/60 bg-card py-1 pl-1 pr-3 shadow-card focus:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label="Account">
          <Avatar name={user.name} src={user.avatarUrl} />
          <span className="hidden max-w-36 truncate text-sm font-medium sm:block">{user.name}</span>
          <ChevronsUpDown className="hidden size-3.5 text-muted-foreground sm:block" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <div className="px-2 py-1.5">
          <div className="truncate text-sm font-medium">{user.name}</div>
          <div className="truncate text-xs text-muted-foreground">{user.email}</div>
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => router.push("/account")}><UserRound /> Account & security</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => logoutAction()}><LogOut /> Sign out</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
