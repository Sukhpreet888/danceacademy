"use client";
import { useEffect } from "react";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";

export function PageSkeleton() {
  return (
    <div className="animate-pulse">
      <div className="h-7 w-56 rounded bg-muted" />
      <div className="mt-2 h-4 w-80 rounded bg-muted/70" />
      <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="h-24 rounded-lg bg-muted/60" />)}</div>
      <div className="mt-6 h-80 rounded-lg bg-muted/50" />
    </div>
  );
}

export function ErrorState({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-24 text-center">
      <div className="flex size-11 items-center justify-center rounded-full bg-red-100 text-red-600 dark:bg-red-500/15"><AlertTriangle className="size-5" /></div>
      <h2 className="text-lg font-semibold">Something went wrong</h2>
      <p className="max-w-sm text-sm text-muted-foreground">We couldn&apos;t load this page. The problem has been logged{error.digest ? ` (ref ${error.digest})` : ""}.</p>
      <Button onClick={reset}>Try again</Button>
    </div>
  );
}
