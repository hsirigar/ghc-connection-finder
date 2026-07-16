"use client";

// Small form primitives shared by the three submission flows. Plain
// controlled inputs - a form library would be more code than this at this size.

import { useState } from "react";

export function Field({ label, required, hint, children }: { label: string; required?: boolean; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-sm font-medium text-stone-800">
        {label}
        {required && <span className="text-red-600"> *</span>}
      </span>
      {hint && <span className="block text-xs text-stone-500">{hint}</span>}
      {children}
    </label>
  );
}

export const inputClass =
  "w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-purple-400";

export function TextInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={inputClass} />;
}

export function TextArea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea rows={3} {...props} className={inputClass} />;
}

/** Comma-separated tag entry; simplest robust input for free-form tags. */
export function TagInput({ value, onChange, placeholder }: { value: string[]; onChange: (tags: string[]) => void; placeholder?: string }) {
  const [text, setText] = useState(value.join(", "));
  return (
    <input
      className={inputClass}
      value={text}
      placeholder={placeholder ?? "e.g. machine learning, security, career growth"}
      onChange={(e) => {
        setText(e.target.value);
        onChange(
          e.target.value
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean)
        );
      }}
    />
  );
}

export function CheckboxGroup<T extends string>({ options, value, onChange, labels, max }: { options: readonly T[]; value: T[]; onChange: (v: T[]) => void; labels?: Partial<Record<T, string>>; max?: number }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((opt) => {
        const checked = value.includes(opt);
        const capped = !checked && max !== undefined && value.length >= max;
        return (
          <button
            type="button"
            key={opt}
            disabled={capped}
            onClick={() => onChange(checked ? value.filter((v) => v !== opt) : [...value, opt])}
            className={`rounded-full border px-3 py-1 text-sm transition ${
              checked
                ? "border-purple-600 bg-purple-600 text-white"
                : capped
                  ? "border-stone-200 bg-stone-50 text-stone-300"
                  : "border-stone-300 bg-white text-stone-700 hover:border-purple-400"
            }`}
          >
            {labels?.[opt] ?? opt.replace(/_/g, " ")}
          </button>
        );
      })}
    </div>
  );
}

/** A left↔right personality slider; unset until touched. */
export function AxisSlider({ left, right, value, onChange }: { left: string; right: string; value: number | undefined; onChange: (v: number) => void }) {
  return (
    <div className="flex items-center gap-3">
      <span className={`w-24 text-right text-xs ${value !== undefined && value < 50 ? "font-semibold text-purple-800" : "text-stone-500"}`}>{left}</span>
      <input
        type="range"
        min={0}
        max={100}
        value={value ?? 50}
        onChange={(e) => onChange(Number(e.target.value))}
        className="flex-1 accent-purple-700"
      />
      <span className={`w-24 text-xs ${value !== undefined && value > 50 ? "font-semibold text-purple-800" : "text-stone-500"}`}>{right}</span>
    </div>
  );
}

export function RadioGroup<T extends string>({ options, value, onChange, labels }: { options: readonly T[]; value: T | null; onChange: (v: T) => void; labels?: Partial<Record<T, string>> }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((opt) => (
        <button
          type="button"
          key={opt}
          onClick={() => onChange(opt)}
          className={`rounded-full border px-3 py-1 text-sm transition ${
            value === opt ? "border-purple-600 bg-purple-600 text-white" : "border-stone-300 bg-white text-stone-700 hover:border-purple-400"
          }`}
        >
          {labels?.[opt] ?? opt.replace(/_/g, " ")}
        </button>
      ))}
    </div>
  );
}

export function Notice({ kind, children }: { kind: "success" | "error" | "info"; children: React.ReactNode }) {
  const styles = {
    success: "border-green-300 bg-green-50 text-green-900",
    error: "border-red-300 bg-red-50 text-red-900",
    info: "border-blue-200 bg-blue-50 text-blue-900",
  }[kind];
  return <div className={`rounded-lg border px-4 py-3 text-sm ${styles}`}>{children}</div>;
}

export function SubmitButton({ busy, children }: { busy: boolean; children: React.ReactNode }) {
  return (
    <button
      type="submit"
      disabled={busy}
      className="rounded-lg bg-purple-700 px-5 py-2.5 text-sm font-medium text-white hover:bg-purple-800 disabled:opacity-50"
    >
      {busy ? "Submitting…" : children}
    </button>
  );
}
