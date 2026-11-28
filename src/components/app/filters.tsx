"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { Input, NativeSelect } from "@/components/ui/input";
import { cn } from "@/lib/utils";

function useSetParam() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  return (entries: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(entries)) { if (v) next.set(k, v); else next.delete(k); }
    next.delete("page");
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  };
}

export function SearchInput({ placeholder = "Search…", param = "q", className }: { placeholder?: string; param?: string; className?: string }) {
  const params = useSearchParams();
  const set = useSetParam();
  const [v, setV] = useState(params.get(param) ?? "");
  useEffect(() => {
    const t = setTimeout(() => { if ((params.get(param) ?? "") !== v) set({ [param]: v || null }); }, 300);
    return () => clearTimeout(t);
  }, [v]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className={cn("relative w-full sm:w-64", className)}>
      <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} className="pl-8" />
    </div>
  );
}

export function FilterSelect({ param, options, placeholder, className }: { param: string; options: { value: string; label: string }[]; placeholder: string; className?: string }) {
  const params = useSearchParams();
  const set = useSetParam();
  return (
    <NativeSelect value={params.get(param) ?? ""} onChange={(e) => set({ [param]: e.target.value || null })} className={cn("w-full sm:w-44", className)}>
      <option value="">{placeholder}</option>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </NativeSelect>
  );
}

export function DateRange({ fromParam = "from", toParam = "to" }: { fromParam?: string; toParam?: string }) {
  const params = useSearchParams();
  const set = useSetParam();
  return (
    <div className="flex items-center gap-1.5">
      <Input type="date" className="w-[9.5rem]" value={params.get(fromParam) ?? ""} onChange={(e) => set({ [fromParam]: e.target.value || null })} />
      <span className="text-xs text-muted-foreground">to</span>
      <Input type="date" className="w-[9.5rem]" value={params.get(toParam) ?? ""} onChange={(e) => set({ [toParam]: e.target.value || null })} />
    </div>
  );
}

export function Toolbar({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-col gap-2 border-b px-4 py-3 sm:flex-row sm:flex-wrap sm:items-center">{children}</div>;
}
