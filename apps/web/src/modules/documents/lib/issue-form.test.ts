import { describe, expect, it } from "vitest";
import type { DocumentType } from "@big-brain/types";
import { fieldError, fieldErrors, firstIncompleteStep, issuableTypes, mergePrefill, monthOptions, visibleSteps } from "./issue-form";
import { uploadTitle } from "./uploads";

const salary: DocumentType = {
  id: "salary-certificate",
  name: "Salary certificate",
  description: "",
  department: "HR",
  entityIds: ["solutions", "lab"],
  fields: [
    { id: "position", label: "Position", kind: "text", required: true, prefilled: true },
    { id: "joiningDate", label: "Joining date", kind: "date", required: true, prefilled: true },
    { id: "monthlySalary", label: "Monthly gross salary", kind: "money", required: true, prefilled: true },
    { id: "purpose", label: "Purpose", kind: "text", required: false },
  ],
};

describe("issue form", () => {
  it("says how to fix each field", () => {
    expect(fieldError(salary.fields[0]!, "")).toBe("Enter the position.");
    expect(fieldError(salary.fields[1]!, "18/11/2026")).toBe("Choose a date for joining date.");
    expect(fieldError(salary.fields[2]!, 12.5)).toMatch(/in taka/);
    expect(fieldError(salary.fields[3]!, undefined)).toBeUndefined();
    expect(fieldErrors(salary, { position: "Developer", joiningDate: "2025-03-02", monthlySalary: 75_000_00 })).toEqual({});
  });

  it("lands a reopened draft on the first step that needs work", () => {
    expect(firstIncompleteStep({ typeId: null, entityId: null, personId: null, fields: {} }, undefined)).toBe(0);
    expect(firstIncompleteStep({ typeId: "salary-certificate", entityId: null, personId: null, fields: {} }, salary)).toBe(1);
    expect(firstIncompleteStep({ typeId: "salary-certificate", entityId: "lab", personId: null, fields: {} }, salary)).toBe(2);
    expect(firstIncompleteStep({ typeId: "salary-certificate", entityId: "lab", personId: "usr_nadia", fields: {} }, salary)).toBe(3);
    expect(
      firstIncompleteStep(
        { typeId: "salary-certificate", entityId: "lab", personId: "usr_nadia", fields: { position: "RA", joiningDate: "2025-03-02", monthlySalary: 1 } },
        salary,
      ),
    ).toBe(4);
  });

  it("refreshes prefilled fields and keeps what was typed elsewhere", () => {
    const merged = mergePrefill(salary, { position: "Old", purpose: "Visa" }, { position: "Researcher", monthlySalary: 95_000_00 });
    expect(merged).toEqual({ position: "Researcher", monthlySalary: 95_000_00, purpose: "Visa" });
  });

  it("lists pay months newest first in Dhaka time", () => {
    // 20:00 UTC on 30 Nov is already 1 Dec in Dhaka.
    const months = monthOptions(Date.parse("2026-11-30T20:00:00Z"), 3);
    expect(months).toEqual([
      { value: "2026-12", label: "December 2026" },
      { value: "2026-11", label: "November 2026" },
      { value: "2026-10", label: "October 2026" },
    ]);
    expect(monthOptions(Date.parse("2026-01-15T04:00:00Z"), 2).map((m) => m.value)).toEqual(["2026-01", "2025-12"]);
  });

  it("names uploads from their kind or file name", () => {
    expect(uploadTitle("cv", "misbah.pdf")).toBe("CV");
    expect(uploadTitle("other", "bank_statement-oct.pdf")).toBe("bank statement oct");
  });

  it("offers the types that belong where the flow opened", () => {
    const ids = ["offer-letter", "appointment-letter", "experience-certificate", "salary-certificate", "noc", "payslip"] as const;
    const types = ids.map((id) => ({ ...salary, id }));
    const pick = (opts: Parameters<typeof issuableTypes>[1]) => issuableTypes(types, opts).map((t) => t.id);
    expect(pick({ personStatus: "invited", superadmin: true })).toEqual(["offer-letter", "appointment-letter"]);
    expect(pick({ personStatus: "active", superadmin: true })).toEqual(["experience-certificate", "salary-certificate", "noc"]);
    expect(pick({ personStatus: "active", superadmin: false })).toEqual(["experience-certificate", "noc"]);
    expect(pick({ superadmin: false })).toEqual(["offer-letter", "appointment-letter", "experience-certificate", "noc"]);
    // A saved draft keeps its type.
    expect(pick({ personStatus: "active", superadmin: false, keep: "salary-certificate" })).toContain("salary-certificate");
  });

  it("drops the person step when the flow opens for one person", () => {
    expect(visibleSteps(true).map((s) => s.id)).toEqual(["type", "entity", "details", "preview"]);
    expect(visibleSteps(false)).toHaveLength(5);
  });
});
