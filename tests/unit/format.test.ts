import { describe, expect, it } from "vitest";
import { formatPaise, formatPhone, initials, percentChange, rupeesToPaise } from "@/lib/format";

describe("formatPaise", () => {
  it("formats whole rupees without decimals", () => {
    expect(formatPaise(150000)).toBe("₹1,500");
  });

  it("shows two decimals when there are paise", () => {
    expect(formatPaise(150050)).toBe("₹1,500.50");
    expect(formatPaise(1)).toBe("₹0.01");
  });

  it("uses Indian digit grouping", () => {
    expect(formatPaise(123456700)).toBe("₹12,34,567");
  });

  it("rejects non-integer paise", () => {
    expect(() => formatPaise(10.5)).toThrow(TypeError);
  });
});

describe("rupeesToPaise", () => {
  it.each([
    ["1499", 149900],
    ["1,499.50", 149950],
    ["₹ 1,499.5", 149950],
    ["0.01", 1],
    ["1.1", 110], // float maths would give 110.00000000000001
    [1999, 199900],
  ])("%s → %d paise", (input, expected) => {
    expect(rupeesToPaise(input)).toBe(expected);
  });

  it.each(["", "abc", "-5", "1.999", "1e5", "12.3.4"])("rejects %s", (input) => {
    expect(rupeesToPaise(input)).toBeNull();
  });
});

describe("percentChange", () => {
  it("computes rounded % change", () => {
    expect(percentChange(112, 100)).toBe(12);
    expect(percentChange(90, 100)).toBe(-10);
  });

  it("returns null with no baseline, 0 when both are zero", () => {
    expect(percentChange(5, 0)).toBeNull();
    expect(percentChange(0, 0)).toBe(0);
  });
});

describe("display helpers", () => {
  it("formats 10-digit phones", () => {
    expect(formatPhone("9876543210")).toBe("98765 43210");
    expect(formatPhone("12345")).toBe("12345");
  });

  it("derives initials", () => {
    expect(initials("Arjun Mehta")).toBe("AM");
    expect(initials("Priya Lakshmi Nair")).toBe("PN");
    expect(initials("Ravi")).toBe("RA");
  });
});
