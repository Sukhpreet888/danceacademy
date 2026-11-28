"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/input";
import { Switch } from "@/components/ui/misc";
import { useAction } from "@/components/app/use-action";
import { assignStaffAction } from "@/server/actions/org";

export function AssignStaff({ slug, batchId, options }: { slug: string; batchId: string; options: { value: string; label: string }[] }) {
  const [memberId, setMemberId] = useState("");
  const [primary, setPrimary] = useState(false);
  const { exec, pending } = useAction(assignStaffAction);
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
      <NativeSelect value={memberId} onChange={(e) => setMemberId(e.target.value)} className="sm:w-64">
        <option value="">Choose staff member…</option>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </NativeSelect>
      <label className="flex items-center gap-2 text-sm"><Switch checked={primary} onCheckedChange={setPrimary} /> Primary instructor</label>
      <Button size="sm" disabled={!memberId} loading={pending} onClick={() => exec(slug, batchId, { memberId, isPrimary: primary }).then((r) => r.ok && setMemberId(""))}>Assign</Button>
    </div>
  );
}
