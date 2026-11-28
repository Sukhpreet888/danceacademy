import Link from "next/link";
import { Button } from "@/components/ui/button";
export default function NotFound() {
  return (
    <div className="flex min-h-[70vh] flex-col items-center justify-center gap-3 text-center">
      <div className="text-5xl font-bold text-muted-foreground/40">404</div>
      <h1 className="text-lg font-semibold">Page not found</h1>
      <p className="text-sm text-muted-foreground">It may have moved, or you may not have access to it.</p>
      <Button asChild variant="outline"><Link href="/">Go home</Link></Button>
    </div>
  );
}
