import type { DocumentFields, DocumentType, DocumentTypeId } from "@big-brain/types";
import { monthLabel } from "@big-brain/api-client/modules/documents";

/** JSON with object keys sorted, so the same data always hashes the same. */
export function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableJson(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

/** "Payslip, October 2026" for payslips, the type name otherwise. */
export function titleFor(typeId: DocumentTypeId | string, typeName: string, fields: DocumentFields): string {
  if (typeId === "payslip" && typeof fields.payMonth === "string" && fields.payMonth) return `${typeName}, ${monthLabel(fields.payMonth)}`;
  return typeName;
}

export function typeMap(types: DocumentType[]): Map<string, DocumentType> {
  return new Map(types.map((t) => [t.id, t]));
}

/** Escapes % and _ for a LIKE pattern used with ESCAPE '\'. */
export function likePattern(q: string): string {
  return `%${q.toLowerCase().replace(/[\%_]/g, (m) => `\${m}`)}%`;
}
