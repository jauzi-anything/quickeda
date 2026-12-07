// PII masking (FR-23, TDD section 10.3). Runs in the worker before values
// reach the main thread.

import type { PiiKind } from "../types";

function stars(n: number): string {
  return "*".repeat(Math.max(0, n));
}

export function maskEmail(value: string): string {
  const at = value.lastIndexOf("@");
  if (at <= 0) return maskGeneric(value);
  const local = value.slice(0, at);
  const domain = value.slice(at);
  const keep = Math.min(2, Math.max(1, local.length - 1));
  return `${local.slice(0, keep)}***${domain}`;
}

export function maskPhone(value: string): string {
  const v = value.trim();
  if (v.length <= 8) return maskGeneric(v);
  return `${v.slice(0, 4)}${stars(v.length - 8)}${v.slice(-4)}`;
}

export function maskNik(value: string): string {
  const v = value.trim();
  if (v.length <= 4) return stars(v.length);
  return `${v.slice(0, 4)}${stars(v.length - 4)}`;
}

export function maskName(value: string): string {
  const v = value.trim();
  if (v.length === 0) return v;
  return `${v[0]}${stars(v.length - 1)}`;
}

function maskGeneric(value: string): string {
  if (value.length <= 2) return stars(value.length);
  return `${value[0]}${stars(value.length - 2)}${value[value.length - 1]}`;
}

export function maskValue(value: string, kind: PiiKind | undefined): string {
  if (value === null || value === undefined) return value;
  const s = String(value);
  switch (kind) {
    case "email":
      return maskEmail(s);
    case "phone":
      return maskPhone(s);
    case "nik":
      return maskNik(s);
    case "person_name":
      return maskName(s);
    default:
      return maskGeneric(s);
  }
}
