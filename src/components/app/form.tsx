"use client";
import * as React from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch, Checkbox } from "@/components/ui/misc";
import { cn, DAY_NAMES } from "@/lib/utils";
import type { ActionResult } from "@/server/web/action";
import { useAction } from "./use-action";
import { ImageUpload } from "./image-upload";

export type FieldType = "proof" | "note" | "text" | "email" | "tel" | "url" | "number" | "money" | "textarea" | "select" | "date" | "time" | "datetime" | "switch" | "multi" | "days" | "image" | "password" | "color" | "section";

export interface Field {
  name: string;
  label?: string;
  type?: FieldType;
  options?: { value: string; label: string }[];
  placeholder?: string;
  help?: string;
  required?: boolean;
  span?: 1 | 2;
  min?: number;
  max?: number;
  step?: number;
  /** show only when predicate on current values is true */
  when?: (v: Values) => boolean;
}
export type Values = Record<string, unknown>;

export function FieldInput({ field, value, onChange, error }: { field: Field; value: unknown; onChange: (v: unknown) => void; error?: string }) {
  const t = field.type ?? "text";
  const id = `f-${field.name}`;
  if (t === "note") return <div className="col-span-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">{field.label}</div>;
  if (t === "section") return <div className="col-span-2 -mb-1 mt-2 border-t pt-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{field.label}</div>;
  const control = (() => {
    switch (t) {
      case "textarea":
        return <Textarea id={id} value={(value as string) ?? ""} placeholder={field.placeholder} onChange={(e) => onChange(e.target.value)} rows={4} />;
      case "select":
        return (
          <NativeSelect id={id} value={(value as string) ?? ""} onChange={(e) => onChange(e.target.value)}>
            {!field.required && <option value="">{field.placeholder ?? "—"}</option>}
            {field.required && !value && <option value="" disabled>{field.placeholder ?? "Select…"}</option>}
            {field.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </NativeSelect>
        );
      case "switch":
        return (
          <div className="flex h-9 items-center gap-2">
            <Switch id={id} checked={!!value} onCheckedChange={(c) => onChange(c)} />
            {field.placeholder && <span className="text-sm text-muted-foreground">{field.placeholder}</span>}
          </div>
        );
      case "multi": {
        const arr = (value as string[]) ?? [];
        return (
          <div className="grid gap-2 rounded-md border p-3 sm:grid-cols-2">
            {field.options?.map((o) => (
              <label key={o.value} className="flex items-center gap-2 text-sm">
                <Checkbox checked={arr.includes(o.value)} onCheckedChange={(c) => onChange(c ? [...arr, o.value] : arr.filter((x) => x !== o.value))} />
                {o.label}
              </label>
            ))}
          </div>
        );
      }
      case "days": {
        const arr = ((value as number[]) ?? []).map(Number);
        return (
          <div className="flex flex-wrap gap-1.5">
            {[1, 2, 3, 4, 5, 6, 0].map((d) => (
              <button
                type="button"
                key={d}
                onClick={() => onChange(arr.includes(d) ? arr.filter((x) => x !== d) : [...arr, d])}
                className={cn("h-8 w-11 rounded-md border text-xs font-medium transition-colors", arr.includes(d) ? "border-primary bg-primary text-primary-foreground" : "hover:bg-accent")}
              >
                {DAY_NAMES[d]}
              </button>
            ))}
          </div>
        );
      }
      case "image":
        return <ImageUpload value={(value as string) ?? ""} onChange={onChange} />;
      case "proof":
        return <ImageUpload private label="Upload screenshot" value={(value as string) ?? ""} onChange={onChange} />;
      case "money":
        return (
          <div className="relative">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">₹</span>
            <Input id={id} type="number" inputMode="decimal" min={0} step={field.step ?? 1} className="pl-7" value={(value as string) ?? ""} placeholder={field.placeholder} onChange={(e) => onChange(e.target.value)} />
          </div>
        );
      case "color":
        return <Input id={id} type="color" className="h-9 w-20 p-1" value={(value as string) || "#6366f1"} onChange={(e) => onChange(e.target.value)} />;
      default:
        return (
          <Input
            id={id}
            type={t === "datetime" ? "datetime-local" : t}
            value={(value as string) ?? ""}
            placeholder={field.placeholder}
            min={field.min}
            max={field.max}
            step={field.step}
            autoComplete={t === "password" ? "new-password" : undefined}
            onChange={(e) => onChange(e.target.value)}
          />
        );
    }
  })();
  return (
    <div className={cn("flex flex-col gap-1.5", field.span === 2 && "sm:col-span-2")}>
      {field.label && (
        <Label htmlFor={id}>
          {field.label}
          {field.required && <span className="text-destructive"> *</span>}
        </Label>
      )}
      {control}
      {error ? <p className="text-xs text-destructive">{error}</p> : field.help ? <p className="text-xs text-muted-foreground">{field.help}</p> : null}
    </div>
  );
}

export function FormFields({ fields, values, setValues, errors }: { fields: Field[]; values: Values; setValues: (v: Values) => void; errors: Record<string, string> }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {fields.filter((f) => !f.when || f.when(values)).map((f) => (
        <FieldInput key={f.name} field={{ ...f, span: f.span ?? (["textarea", "multi", "image", "proof", "section", "note"].includes(f.type ?? "") ? 2 : 1) }} value={values[f.name]} error={errors[f.name]} onChange={(v) => setValues({ ...values, [f.name]: v })} />
      ))}
    </div>
  );
}

function normalise(values: Values, fields: Field[]) {
  const out: Values = { ...values };
  for (const f of fields) if (f.type === "days") out[f.name] = ((values[f.name] as unknown[]) ?? []).map(Number);
  return out;
}

/** Generic create/edit dialog driven by a field config and a bound server action. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyResult = ActionResult<any>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function FormDialog<T = any>({
  title, description, trigger, fields, initial, action, submitLabel = "Save", onDone, wide, open: controlledOpen, onOpenChange, children, after, onValuesChange,
}: {
  /** Rendered below the fields. */
  after?: React.ReactNode;
  title: string;
  description?: string;
  trigger?: React.ReactNode;
  fields: Field[];
  initial?: Values;
  action: (values: Values) => Promise<AnyResult>;
  submitLabel?: string;
  onDone?: (data: T | undefined) => void;
  wide?: boolean;
  open?: boolean;
  onOpenChange?: (o: boolean) => void;
  children?: React.ReactNode;
  /** Derive dependent values when a field changes (e.g. refill fees when the batch changes). */
  onValuesChange?: (next: Values, prev: Values) => Values | void;
}) {
  const [innerOpen, setInnerOpen] = React.useState(false);
  const open = controlledOpen ?? innerOpen;
  const setOpen = onOpenChange ?? setInnerOpen;
  const [values, setValues] = React.useState<Values>(initial ?? {});
  const { exec, pending, fieldErrors, setFieldErrors } = useAction(action, { onSuccess: (d) => { setOpen(false); onDone?.(d as T); } });
  React.useEffect(() => { if (open) { setValues(initial ?? {}); setFieldErrors({}); onValuesChange?.(initial ?? {}, {}); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent className={wide ? "max-w-2xl" : undefined}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <form
          onSubmit={(e) => { e.preventDefault(); exec(normalise(values, fields)); }}
          className="flex flex-col gap-5"
        >
          {children}
          <FormFields fields={fields} values={values} errors={fieldErrors} setValues={(next) => {
            // Clear the error on any field the user just changed.
            const changed = Object.keys(next).filter((k) => next[k] !== values[k]);
            if (changed.some((k) => fieldErrors[k])) setFieldErrors(Object.fromEntries(Object.entries(fieldErrors).filter(([k]) => !changed.includes(k))));
            setValues(onValuesChange?.(next, values) ?? next);
          }} />
          {after}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" loading={pending}>{submitLabel}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Button that runs an action, optionally after a confirm dialog with an optional reason. */
export function ActionButton<T>({
  action, children, confirm, reason, variant = "outline", size = "sm", className, destructive, onDone,
}: {
  action: (input?: { reason?: string }) => Promise<ActionResult<T>>;
  children: React.ReactNode;
  confirm?: string;
  reason?: string;
  variant?: "default" | "outline" | "ghost" | "destructive" | "secondary";
  size?: "sm" | "default" | "icon";
  className?: string;
  destructive?: boolean;
  onDone?: (d: T | undefined) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const [text, setText] = React.useState("");
  const { exec, pending } = useAction(action, { onSuccess: (d) => { setOpen(false); onDone?.(d); } });
  if (!confirm) return <Button variant={variant} size={size} className={className} loading={pending} onClick={() => exec()}>{children}</Button>;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button variant={variant} size={size} className={className}>{children}</Button></DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Are you sure?</DialogTitle>
          <DialogDescription>{confirm}</DialogDescription>
        </DialogHeader>
        {reason && (
          <div className="flex flex-col gap-1.5">
            <Label>{reason}</Label>
            <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} />
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button variant={destructive ? "destructive" : "default"} loading={pending} onClick={() => exec({ reason: text })}>Confirm</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Inline (page-level) form using the same field system. */
export function InlineForm({ fields, initial, action, submitLabel = "Save changes", disabled }: { fields: Field[]; initial: Values; action: (v: Values) => Promise<AnyResult>; submitLabel?: string; disabled?: boolean }) {
  const [values, setValues] = React.useState<Values>(initial);
  const { exec, pending, fieldErrors } = useAction(action);
  return (
    <form onSubmit={(e) => { e.preventDefault(); exec(normalise(values, fields)); }} className="flex flex-col gap-5">
      <fieldset disabled={disabled} className="contents">
        <FormFields fields={fields} values={values} setValues={setValues} errors={fieldErrors} />
      </fieldset>
      {!disabled && <div><Button type="submit" loading={pending}>{submitLabel}</Button></div>}
    </form>
  );
}
