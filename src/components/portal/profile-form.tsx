"use client";
import { InlineForm, type Values } from "@/components/app/form";
import { updatePortalProfileAction } from "@/server/actions/portal";

export function InlineFormClient({ initial }: { initial: Values }) {
  return <InlineForm initial={initial} action={updatePortalProfileAction} fields={[
    { name: "photoUrl", label: "Profile photo", type: "image" },
    { name: "phone", label: "Phone", type: "tel" },
    { name: "addressLine", label: "Address", span: 2 },
    { name: "city", label: "City" }, { name: "state", label: "State" }, { name: "postalCode", label: "PIN code" },
  ]} />;
}
