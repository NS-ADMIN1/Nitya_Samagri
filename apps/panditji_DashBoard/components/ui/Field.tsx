// apps/panditji_DashBoard/components/ui/Field.tsx
//
// Form building blocks: a labelled wrapper (Field) plus Input, Select,
// Textarea and Checkbox that share one look. Always pass the same `id` to
// Field and the control inside it so the label is linked.

import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";

export const CONTROL =
  "w-full rounded-[10px] border bg-white px-3.5 font-sans text-sm text-navy outline-none placeholder:text-muted focus:border-navy focus:ring-2 focus:ring-gold/60 disabled:bg-mist disabled:text-slate read-only:bg-[#F5F6F8] read-only:text-slate";

interface FieldProps {
  id: string;
  label: string;
  /** Short hint under the control. */
  helper?: ReactNode;
  /** Validation message; replaces the helper and is announced to screen readers. */
  error?: string;
  children: ReactNode;
  className?: string;
}

export function Field({ id, label, helper, error, children, className = "" }: FieldProps) {
  return (
    <div className={`flex min-w-0 flex-col gap-1.5 ${className}`}>
      <label htmlFor={id} className="text-[13px] font-semibold text-navy">
        {label}
      </label>
      {children}
      {error ? (
        <span id={`${id}-error`} role="alert" className="text-[12.5px] font-medium text-danger">
          {error}
        </span>
      ) : (
        helper && <span className="text-[12.5px] text-muted">{helper}</span>
      )}
    </div>
  );
}

interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "className" | "prefix"> {
  /** Shown in a grey box before the value, e.g. "+91" or "₹". */
  prefix?: string;
  invalid?: boolean;
  /** Bigger text, for amounts and OTP codes. */
  large?: boolean;
  className?: string;
}

export function Input({ prefix, invalid = false, large = false, className = "", ...rest }: InputProps) {
  const border = invalid ? "border-danger" : "border-field";
  const height = large ? "h-[54px] text-xl font-bold" : "h-11";
  const errorId = invalid && rest.id ? `${rest.id}-error` : undefined;
  if (!prefix) {
    return <input aria-invalid={invalid || undefined} aria-describedby={errorId} className={`${CONTROL} ${border} ${height} ${className}`} {...rest} />;
  }
  return (
    <div className={`flex ${large ? "h-[54px]" : "h-11"} items-center overflow-hidden rounded-[10px] border bg-white focus-within:border-navy ${border} ${className}`}>
      <span className="flex h-full items-center border-r border-line bg-mist px-3.5 text-sm font-medium text-slate">{prefix}</span>
      <input
        aria-invalid={invalid || undefined}
        aria-describedby={errorId}
        className={`h-full min-w-0 flex-1 bg-transparent px-3.5 font-sans text-navy outline-none placeholder:text-muted ${large ? "text-xl font-bold" : "text-sm"}`}
        {...rest}
      />
    </div>
  );
}

export function Select({ children, className = "", ...rest }: Omit<SelectHTMLAttributes<HTMLSelectElement>, "className"> & { className?: string }) {
  return (
    <select className={`${CONTROL} h-11 cursor-pointer border-field pr-8 ${className}`} {...rest}>
      {children}
    </select>
  );
}

export function Textarea({ rows = 3, invalid = false, ...rest }: Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "className"> & { invalid?: boolean }) {
  return <textarea rows={rows} aria-invalid={invalid || undefined} className={`${CONTROL} ${invalid ? "border-danger" : "border-field"} resize-y py-3 leading-relaxed`} {...rest} />;
}

interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "className"> {
  label: ReactNode;
}

/** A 20px checkbox with its label; the whole row is the click target (44px tall). */
export function Checkbox({ label, ...rest }: CheckboxProps) {
  return (
    <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2.5 text-sm font-medium text-navy">
      <input type="checkbox" className="h-5 w-5 cursor-pointer accent-navy" {...rest} />
      {label}
    </label>
  );
}
