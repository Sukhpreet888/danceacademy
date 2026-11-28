"use client";
import { Megaphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/app/form";
import { sendAnnouncementAction } from "@/server/actions/org";

export function AnnounceDialog({ slug, targets }: { slug: string; targets: { value: string; label: string }[] }) {
  return (
    <FormDialog title="Send announcement" description="Delivered to students (and guardians, if enabled) through your configured channels." trigger={<Button size="sm"><Megaphone /> Send announcement</Button>}
      initial={{ target: "all", essential: false }}
      fields={[
        { name: "target", label: "Audience", type: "select", required: true, options: [{ value: "all", label: "All active students" }, ...targets], span: 2 },
        { name: "title", label: "Title", required: true, span: 2 },
        { name: "body", label: "Message", type: "textarea", required: true },
        { name: "essential", label: "Essential", type: "switch", placeholder: "Essential notice (ignores marketing opt-outs)", help: "Only for operational notices, e.g. closures. Promotional messages respect student opt-outs." },
      ]}
      action={(v) => sendAnnouncementAction(slug, v)} />
  );
}
