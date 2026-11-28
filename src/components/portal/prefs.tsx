"use client";
import { Switch } from "@/components/ui/misc";
import { useAction } from "@/components/app/use-action";
import { setPreferenceAction } from "@/server/actions/portal";
import type { NotificationCategory, NotificationChannel } from "@prisma/client";

export function PrefToggle({ channel, category, on }: { channel: NotificationChannel; category: NotificationCategory; on: boolean }) {
  const { exec, pending } = useAction(setPreferenceAction);
  return <Switch checked={on} disabled={pending} onCheckedChange={(c) => exec(channel, category, c)} aria-label={`${category} via ${channel}`} />;
}
