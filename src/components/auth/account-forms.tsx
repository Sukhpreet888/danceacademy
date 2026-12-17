"use client";
import { InlineForm, ActionButton } from "@/components/app/form";
import { Section } from "@/components/app/page";
import { changePasswordAction, revokeSessionsAction, updateProfileAction } from "@/server/actions/auth";

export function AccountForms({ user }: { user: { name: string; phone: string; parentPhone: string; avatarUrl: string } }) {
  return (
    <div className="flex flex-col gap-6">
      <Section title="Profile">
        <InlineForm initial={user} action={(v) => updateProfileAction({ name: String(v.name ?? ""), phone: String(v.phone ?? ""), parentPhone: String(v.parentPhone ?? ""), avatarUrl: String(v.avatarUrl ?? "") })} fields={[
          { name: "avatarUrl", label: "Photo", type: "image" }, { name: "name", label: "Name", required: true }, { name: "phone", label: "Phone", type: "tel" }, { name: "parentPhone", label: "Parent's phone", type: "tel", help: "For students" },
        ]} />
      </Section>
      <Section title="Change password" description="Other devices are signed out when you change your password.">
        <InlineForm initial={{ current: "", next: "" }} submitLabel="Update password" action={(v) => changePasswordAction({ current: String(v.current ?? ""), next: String(v.next ?? "") })} fields={[
          { name: "current", label: "Current password", type: "password", required: true }, { name: "next", label: "New password", type: "password", required: true, help: "At least 8 characters with a letter and a number" },
        ]} />
      </Section>
      <Section title="Sessions" actions={<ActionButton action={() => revokeSessionsAction()} confirm="Sign out of all other devices?">Sign out other devices</ActionButton>}>
        <p className="text-sm text-muted-foreground">Signed in on a shared computer? Sign out everywhere except this device.</p>
      </Section>
    </div>
  );
}
