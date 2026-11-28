"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { ActionResult } from "@/server/web/action";

/** Call a server action with toast feedback and router refresh. */
export function useAction<A extends unknown[], T>(action: (...args: A) => Promise<ActionResult<T>>, opts: { onSuccess?: (data: T | undefined) => void; refresh?: boolean; quiet?: boolean } = {}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const exec = (...args: A) =>
    new Promise<ActionResult<T>>((resolve) => {
      start(async () => {
        const res = await action(...args);
        if (res.ok) {
          setFieldErrors({});
          setError(null);
          if (res.message && !opts.quiet) toast.success(res.message);
          opts.onSuccess?.(res.data);
          if (opts.refresh !== false) router.refresh();
        } else {
          setFieldErrors(res.fieldErrors ?? {});
          setError(res.error);
          toast.error(res.error);
        }
        resolve(res);
      });
    });
  return { exec, pending, fieldErrors, error, setFieldErrors };
}
