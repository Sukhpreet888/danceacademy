import { cn, initials } from "@/lib/utils";

export function Avatar({ name, src, className, color }: { name: string; src?: string | null; className?: string; color?: string }) {
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt={name} className={cn("size-8 shrink-0 rounded-full object-cover", className)} />;
  }
  return (
    <span
      className={cn("inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary", className)}
      style={color ? { backgroundColor: color + "22", color } : undefined}
    >
      {initials(name)}
    </span>
  );
}
