"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Circle, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * The Nexora class room: the Daily.co video call inside our own page, with the class title, a recording
 * notice and a countdown. At the end time the call is removed (Daily also closes the room by itself).
 */
export function VideoRoom({ title, roomUrl, token, endsAt, back }: { title: string; roomUrl: string; token: string; endsAt: string; back: string }) {
  const end = new Date(endsAt).getTime();
  const [left, setLeft] = useState(() => end - Date.now());
  useEffect(() => {
    const t = setInterval(() => setLeft(end - Date.now()), 1000);
    return () => clearInterval(t);
  }, [end]);
  const over = left <= 0;
  const mm = Math.max(0, Math.floor(left / 60_000));
  const ss = Math.max(0, Math.floor((left % 60_000) / 1000));
  const endLabel = new Date(end).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" });
  return (
    <div className="flex h-screen flex-col bg-neutral-950 text-white">
      <header className="flex flex-wrap items-center gap-3 px-4 py-2.5">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.png" alt="" width={28} height={28} className="size-7 rounded-lg" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold">{title}</div>
          <div className="text-[11px] text-white/60">Nexora Tutors class room · ends at {endLabel} (IST)</div>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-red-500/15 px-2.5 py-1 text-[11px] font-medium text-red-300" title="This class is recorded">
          <Circle className="size-2.5 fill-red-400 text-red-400" /> Recorded
        </span>
        <span data-testid="room-countdown" className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums ${!over && left < 5 * 60_000 ? "bg-amber-400 text-black" : "bg-white/10"}`}>
          <Clock className="size-3.5" /> {over ? "Ended" : `${mm}:${String(ss).padStart(2, "0")} left`}
        </span>
        <Button asChild size="sm" variant="secondary"><Link href={back}>Leave</Link></Button>
      </header>
      {over ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
          <h1 className="text-xl font-semibold">This class has ended</h1>
          <p className="text-sm text-white/70">The time is up, so the room has closed. The recording will appear under Recordings shortly.</p>
          <Button asChild variant="secondary"><Link href={back}>Back to my page</Link></Button>
        </div>
      ) : (
        <iframe
          title={title}
          src={`${roomUrl}?t=${encodeURIComponent(token)}`}
          allow="camera; microphone; fullscreen; display-capture; autoplay; clipboard-write"
          className="w-full flex-1 border-0"
        />
      )}
    </div>
  );
}
