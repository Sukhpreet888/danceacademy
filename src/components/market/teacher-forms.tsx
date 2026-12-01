"use client";
import { InlineForm, type Field } from "@/components/app/form";
import { updateTeacherProfileAction } from "@/server/actions/market";

const fields: Field[] = [
  { name: "displayName", label: "Display name", required: true, span: 2 },
  { name: "headline", label: "Headline", span: 2, placeholder: "Kathak teacher, 10 years on stage" },
  { name: "subjects", label: "Subjects", span: 2, help: "Comma-separated" },
  { name: "bio", label: "About you", type: "textarea", span: 2 },
];

export function TeacherProfileForm({ initial }: { initial: Record<string, string> }) {
  return <InlineForm fields={fields} initial={initial} action={updateTeacherProfileAction} />;
}
