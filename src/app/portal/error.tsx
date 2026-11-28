"use client";
import { ErrorState } from "@/components/app/states";
export default function Error(props: { error: Error & { digest?: string }; reset: () => void }) { return <ErrorState {...props} />; }
