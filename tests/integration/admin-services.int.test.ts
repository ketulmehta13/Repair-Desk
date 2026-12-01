import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

// Point the services' shared `db` at the *_test database, and keep notifications out of the way.
vi.mock("@/lib/db", async () => {
  const { createTestClient } = await import("./test-db");
  return { db: createTestClient() };
});
vi.mock("@/lib/defer", () => ({ deferAfterResponse: vi.fn() }));

import type { CurrentUser } from "@/lib/authz";
import { db } from "@/lib/db";
import { deferAfterResponse } from "@/lib/defer";
import { listCustomers } from "@/lib/services/customer.service";
import { getJobDetail } from "@/lib/services/job-detail.service";
import { bulkAssignTechnician, createJob, updateJobDetails } from "@/lib/services/job-admin.service";
import { setTechnicianActive } from "@/lib/services/technician.service";
import { resetDatabase } from "./test-db";

let admin: CurrentUser;
let techId: string;
let otherTechId: string;

const jobInput = (overrides: Record<string, string> = {}) => ({
  customerPhone: "9876543210",
  customerName: "Aarav Sharma",
  deviceType: "PHONE",
  brand: "Apple",
  model: "iPhone 13",
  problemDescription: "Cracked screen",
  ...overrides,
});

afterAll(async () => {
  await db.$disconnect();
});

beforeEach(async () => {
  await resetDatabase(db);
  vi.mocked(deferAfterResponse).mockClear();
  const a = await db.user.create({ data: { name: "Admin", email: "admin@t.local", passwordHash: "x", role: "ADMIN" } });
  const t1 = await db.user.create({ data: { name: "Arjun", email: "arjun@t.local", passwordHash: "x", role: "TECHNICIAN" } });
  const t2 = await db.user.create({ data: { name: "Priya", email: "priya@t.local", passwordHash: "x", role: "TECHNICIAN" } });
  admin = { id: a.id, name: a.name, email: a.email, role: "ADMIN", avatarUrl: null };
  techId = t1.id;
  otherTechId = t2.id;
});

describe("createJob", () => {
  it("creates the customer, an RD number, the RECEIVED event and an audit row", async () => {
    const job = await createJob(jobInput({ technicianId: techId }), admin);

    expect(job.jobNumber).toBe("RD-1001");
    const saved = await db.job.findUniqueOrThrow({ where: { id: job.id }, include: { customer: true, events: true } });
    expect(saved).toMatchObject({ status: "RECEIVED", technicianId: techId, customer: { phone: "9876543210", name: "Aarav Sharma" } });
    expect(saved.trackingToken).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(saved.events).toEqual([expect.objectContaining({ fromStatus: null, toStatus: "RECEIVED", actorType: "ADMIN", actorId: admin.id })]);
    expect(await db.auditLog.count({ where: { entityId: job.id, action: "job.created" } })).toBe(1);
    expect(deferAfterResponse).toHaveBeenCalledOnce(); // the RECEIVED WhatsApp message is queued
  });

  it("reuses the customer by phone and refreshes their name", async () => {
    await createJob(jobInput(), admin);
    await createJob(jobInput({ customerPhone: "+91 98765 43210", customerName: "Aarav S." }), admin);

    expect(await db.customer.count()).toBe(1);
    expect((await db.customer.findFirstOrThrow()).name).toBe("Aarav S.");
  });

  it("hands out unique, consecutive job numbers under concurrent creates", async () => {
    const jobs = await Promise.all(Array.from({ length: 6 }, (_, i) => createJob(jobInput({ customerPhone: `98765432${10 + i}` }), admin)));
    const numbers = jobs.map((j) => Number(j.jobNumber.slice(3))).sort();
    expect(numbers).toEqual([1001, 1002, 1003, 1004, 1005, 1006]);
  });

  it("refuses an inactive technician", async () => {
    await db.user.update({ where: { id: techId }, data: { isActive: false } });
    await expect(createJob(jobInput({ technicianId: techId }), admin)).rejects.toMatchObject({
      code: "VALIDATION",
      details: { fieldErrors: { technicianId: [expect.any(String)] } },
    });
    expect(await db.job.count()).toBe(0);
  });

  it("validates input before touching the database", async () => {
    await expect(createJob(jobInput({ customerPhone: "123" }), admin)).rejects.toMatchObject({ code: "VALIDATION" });
    expect(await db.customer.count()).toBe(0);
  });
});

describe("job editing and assignment", () => {
  it("won't edit a closed job", async () => {
    const job = await createJob(jobInput(), admin);
    await db.job.update({ where: { id: job.id }, data: { status: "DELIVERED" } });
    await expect(updateJobDetails(job.id, jobInput(), admin)).rejects.toMatchObject({ code: "INVALID_TRANSITION" });
  });

  it("bulk-assigns open jobs and skips closed ones", async () => {
    const [a, b, c] = await Promise.all([1, 2, 3].map((i) => createJob(jobInput({ customerPhone: `900000000${i}` }), admin)));
    await db.job.update({ where: { id: c.id }, data: { status: "CANCELLED" } });

    const result = await bulkAssignTechnician({ jobIds: [a.id, b.id, c.id], technicianId: otherTechId }, admin);

    expect(result).toEqual({ updated: 2, skipped: 1 });
    expect((await db.job.findUniqueOrThrow({ where: { id: c.id } })).technicianId).toBeNull();
    expect(await db.auditLog.count({ where: { action: "job.assigned" } })).toBe(2);
  });
});

describe("visibility", () => {
  it("hides a job from technicians it isn't assigned to", async () => {
    const job = await createJob(jobInput({ technicianId: otherTechId }), admin);
    expect(await getJobDetail(job.id, { type: "TECHNICIAN", userId: techId })).toBeNull();
    expect(await getJobDetail(job.id, { type: "TECHNICIAN", userId: otherTechId })).not.toBeNull();
  });
});

describe("listCustomers", () => {
  it("aggregates jobs and paid totals per customer, and searches by phone digits", async () => {
    const j1 = await createJob(jobInput(), admin);
    const j2 = await createJob(jobInput(), admin);
    await createJob(jobInput({ customerPhone: "9123456789", customerName: "Diya Iyer" }), admin);
    await db.payment.createMany({
      data: [
        { jobId: j1.id, amountPaise: 150_000, method: "CASH", status: "PAID", paidAt: new Date() },
        { jobId: j2.id, amountPaise: 99_900, method: "ONLINE", status: "PAID", paidAt: new Date() },
        { jobId: j2.id, amountPaise: 50_000, method: "ONLINE", status: "CREATED" }, // unpaid link: not counted
      ],
    });

    const all = await listCustomers({ page: 1 });
    expect(all.total).toBe(2);
    expect(all.rows.find((r) => r.phone === "9876543210")).toMatchObject({ jobCount: 2, totalSpentPaise: 249_900 });
    expect(all.rows.find((r) => r.phone === "9123456789")).toMatchObject({ jobCount: 1, totalSpentPaise: 0 });

    const byPhone = await listCustomers({ q: "91234", page: 1 });
    expect(byPhone.rows.map((r) => r.name)).toEqual(["Diya Iyer"]);
  });
});

describe("technician deactivation", () => {
  it("soft-deletes, keeps assigned jobs and records an audit row", async () => {
    const job = await createJob(jobInput({ technicianId: techId }), admin);
    const result = await setTechnicianActive(techId, false, admin);

    expect(result).toEqual({ openJobs: 1 });
    expect((await db.user.findUniqueOrThrow({ where: { id: techId } })).isActive).toBe(false);
    expect((await db.job.findUniqueOrThrow({ where: { id: job.id } })).technicianId).toBe(techId);
    expect(await db.auditLog.count({ where: { action: "technician.deactivated", entityId: techId } })).toBe(1);
  });
});
