import { describe, expect, it } from "vitest";
import { createJobSchema, indianMobileSchema, jobDetailsSchema } from "@/lib/validations/job";
import { createTechnicianSchema, customerSchema, updateTechnicianSchema } from "@/lib/validations/people";

describe("indianMobileSchema", () => {
  it.each([
    ["9876543210", "9876543210"],
    ["98765 43210", "9876543210"],
    ["+91 98765 43210", "9876543210"],
    ["919876543210", "9876543210"],
    ["09876543210", "9876543210"],
    ["98765-43210", "9876543210"],
  ])("normalises %s", (input, expected) => {
    expect(indianMobileSchema.parse(input)).toBe(expected);
  });

  it.each(["", "12345", "5876543210", "98765432101", "abcdefghij"])("rejects %s", (input) => {
    expect(indianMobileSchema.safeParse(input).success).toBe(false);
  });
});

describe("createJobSchema", () => {
  const valid = {
    customerPhone: "9876543210",
    customerName: "Aarav Sharma",
    customerEmail: "",
    deviceType: "PHONE",
    brand: "Apple",
    model: "iPhone 13",
    serialOrImei: "",
    problemDescription: "Cracked screen",
    accessoriesReceived: "",
    expectedReadyAt: "2026-12-05",
    technicianId: "",
  };

  it("treats blank optional form fields as absent", () => {
    const parsed = createJobSchema.parse(valid);
    expect(parsed.customerEmail).toBeUndefined();
    expect(parsed.serialOrImei).toBeUndefined();
    expect(parsed.technicianId).toBeUndefined();
  });

  it("stores the expected date as the END of that day in India", () => {
    const parsed = createJobSchema.parse(valid);
    expect(parsed.expectedReadyAt!.toISOString()).toBe("2026-12-05T18:29:59.000Z");
  });

  it("reports every invalid field at once", () => {
    const result = createJobSchema.safeParse({ ...valid, customerPhone: "123", brand: "", problemDescription: "bad", deviceType: "CAR" });
    expect(result.success).toBe(false);
    const fields = result.error!.issues.map((i) => i.path[0]);
    expect(fields).toEqual(expect.arrayContaining(["customerPhone", "brand", "problemDescription", "deviceType"]));
  });

  it("rejects a malformed email and date", () => {
    expect(createJobSchema.safeParse({ ...valid, customerEmail: "not-an-email" }).success).toBe(false);
    expect(jobDetailsSchema.safeParse({ ...valid, expectedReadyAt: "05/12/2026" }).success).toBe(false);
  });
});

describe("people schemas", () => {
  it("validates customers", () => {
    expect(customerSchema.parse({ name: "Diya Iyer", phone: "+91 98234 56781", email: "" })).toEqual({
      name: "Diya Iyer",
      phone: "9823456781",
      email: undefined,
    });
  });

  it("requires an 8–72 character password for new technicians", () => {
    const base = { name: "Arjun Mehta", email: "ARJUN@Shop.com", avatarUrl: "" };
    expect(createTechnicianSchema.safeParse({ ...base, password: "short" }).success).toBe(false);
    expect(createTechnicianSchema.safeParse({ ...base, password: "x".repeat(73) }).success).toBe(false);
    const ok = createTechnicianSchema.parse({ ...base, password: "longenough" });
    expect(ok.email).toBe("arjun@shop.com"); // normalised for unique lookups at login
  });

  it("keeps the current password when the edit form leaves it blank", () => {
    const parsed = updateTechnicianSchema.parse({ name: "Arjun", email: "a@b.co", password: "", avatarUrl: "" });
    expect(parsed.password).toBeUndefined();
  });

  it("only accepts https avatar URLs", () => {
    const base = { name: "Arjun", email: "a@b.co", password: "longenough" };
    expect(createTechnicianSchema.safeParse({ ...base, avatarUrl: "http://x.com/a.png" }).success).toBe(false);
    expect(createTechnicianSchema.safeParse({ ...base, avatarUrl: "javascript:alert(1)" }).success).toBe(false);
    expect(createTechnicianSchema.safeParse({ ...base, avatarUrl: "https://x.com/a.png" }).success).toBe(true);
  });
});
