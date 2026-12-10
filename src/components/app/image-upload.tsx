"use client";
import { useRef, useState } from "react";
import { ImagePlus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** `private` uploads a payment screenshot only the payee and admins can open (no URL paste box). */
export function ImageUpload({ value, onChange, private: priv, label = "Upload image" }: { value: string; onChange: (v: string) => void; private?: boolean; label?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  async function upload(file: File) {
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch(priv ? "/api/upload?kind=proof" : "/api/upload", { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Upload failed");
      onChange(json.url);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flex items-center gap-3">
      <div className={`flex ${priv ? "size-24" : "size-16"} shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-muted`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {value ? <img src={value} alt="" className={priv ? "size-full object-contain" : "size-full object-cover"} /> : <ImagePlus className="size-5 text-muted-foreground" />}
      </div>
      <div className="flex flex-1 flex-col gap-2">
        <div className="flex gap-2">
          <Button type="button" variant="outline" size="sm" loading={busy} onClick={() => ref.current?.click()}>{value ? "Change" : label}</Button>
          {value && <Button type="button" variant="ghost" size="sm" onClick={() => onChange("")}><X /> Remove</Button>}
        </div>
        {priv ? <p className="text-xs text-muted-foreground">PNG or JPG, under 2 MB. Only you, the person you paid and the Nexora Tutors team can see it.</p>
          : <Input placeholder="…or paste an image URL" value={value} onChange={(e) => onChange(e.target.value)} className="h-8 text-xs" />}
      </div>
      <input ref={ref} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
    </div>
  );
}
