import { beforeEach, describe, expect, it, vi } from "vitest";

// The service module wires a Prisma-backed default; these tests inject fakes instead.
vi.mock("@/lib/db", () => ({ db: {} }));

import { AppError } from "@/lib/errors";
import type { JobStatus } from "@/lib/generated/prisma/enums";
import type { JobActor, TransitionCommand, TransitionJobSnapshot } from "@/lib/jobs/transitions";
import type { ApplyOutcome, JobRepository } from "@/lib/services/job.repository";
import { actorFromUser, createJobService, getJobProgress, type TransitionInput } from "@/lib/services/job.service";

class MemoryJobRepository implements JobRepository {
  readonly jobs = new Map<string, TransitionJobSnapshot>();
  readonly commands: TransitionCommand[] = [];

  add(job: Partial<TransitionJobSnapshot> & { id: string; status: JobStatus }) {
    this.jobs.set(job.id, {
      jobNumber: "RD-1001",
      technicianId: "tech-1",
      customerId: "cust-1",
      quoteAmountPaise: null,
      finalAmountPaise: null,
      hasAfterPhoto: false,
      ...job,
    });
  }

  async findForTransition(jobId: string) {
    const job = this.jobs.get(jobId);
    return job ? { ...job } : null;
  }

  async applyTransition(cmd: TransitionCommand): Promise<ApplyOutcome> {
    const job = this.jobs.get(cmd.jobId);
    if (!job || job.status !== cmd.from) return "conflict"; // mirrors the SQL optimistic lock
    this.jobs.set(cmd.jobId, {
      ...job,
      status: cmd.to,
      quoteAmountPaise: cmd.jobUpdate.quoteAmountPaise ?? job.quoteAmountPaise,
      finalAmountPaise: cmd.jobUpdate.finalAmountPaise ?? job.finalAmountPaise,
    });
    this.commands.push(cmd);
    return "applied";
  }
}

const ADMIN: JobActor = { type: "ADMIN", userId: "admin-1" };
const TECH: JobActor = { type: "TECHNICIAN", userId: "tech-1" };
const OTHER_TECH: JobActor = { type: "TECHNICIAN", userId: "tech-2" };
const CUSTOMER: JobActor = { type: "CUSTOMER", customerId: "cust-1" };
const WEBHOOK: JobActor = { type: "SYSTEM", source: "razorpay_webhook" };

let repo: MemoryJobRepository;
let notified: { jobId: string; status: JobStatus }[];
let jobStatusChanged: ReturnType<typeof vi.fn<(jobId: string, status: JobStatus) => Promise<void>>>;
let deferred: (() => Promise<void>)[];
let service: ReturnType<typeof createJobService>;

beforeEach(() => {
  repo = new MemoryJobRepository();
  notified = [];
  deferred = [];
  jobStatusChanged = vi.fn(async (jobId: string, status: JobStatus) => {
    notified.push({ jobId, status });
  });
  service = createJobService({
    repo,
    notifier: { jobStatusChanged },
    now: () => new Date("2026-12-01T10:00:00Z"),
    defer: (task) => deferred.push(task),
  });
});

const flush = () => Promise.all(deferred.splice(0).map((t) => t()));

async function expectAppError(promise: Promise<unknown>, code: AppError["code"]) {
  await expect(promise).rejects.toBeInstanceOf(AppError);
  await expect(promise).rejects.toMatchObject({ code });
}

describe("transitionJob — happy paths", () => {
  it("walks a job through its whole life, one event per step", async () => {
    repo.add({ id: "j1", status: "RECEIVED" });
    const steps: [JobStatus, JobActor, TransitionInput?][] = [
      ["DIAGNOSED", TECH, { diagnosisNotes: "Display cable torn" }],
      ["QUOTE_SENT", TECH, { quoteAmountPaise: 249_900 }],
      ["APPROVED", CUSTOMER],
      ["IN_REPAIR", TECH],
    ];
    for (const [to, actor, input] of steps) await service.transitionJob("j1", to, actor, input);

    repo.jobs.get("j1")!.hasAfterPhoto = true; // technician uploads the after-repair photo
    await service.transitionJob("j1", "READY", TECH);
    await service.transitionJob("j1", "PAID", WEBHOOK, {
      payment: { razorpayPaymentId: "pay_1", razorpayPaymentLinkId: "plink_1" },
    });
    const result = await service.transitionJob("j1", "DELIVERED", ADMIN);

    expect(result).toEqual({ jobId: "j1", jobNumber: "RD-1001", from: "PAID", to: "DELIVERED" });
    expect(repo.jobs.get("j1")!.status).toBe("DELIVERED");
    expect(repo.commands.map((c) => c.to)).toEqual([
      "DIAGNOSED",
      "QUOTE_SENT",
      "APPROVED",
      "IN_REPAIR",
      "READY",
      "PAID",
      "DELIVERED",
    ]);
    // Every step writes both a timeline event and an audit row.
    for (const cmd of repo.commands) {
      expect(cmd.event.toStatus).toBe(cmd.to);
      expect(cmd.audit.action).toBe("job.status_changed");
    }
    expect(repo.commands.find((c) => c.to === "PAID")!.payment).toMatchObject({ kind: "online", amountPaise: 249_900 });

    await flush();
    expect(notified.map((n) => n.status)).toEqual(repo.commands.map((c) => c.to));
  });

  it("handles the reject → return side path with a diagnosis fee", async () => {
    repo.add({ id: "j2", status: "QUOTE_SENT", quoteAmountPaise: 500_000 });
    await service.transitionJob("j2", "REJECTED", CUSTOMER);
    await service.transitionJob("j2", "RETURNED", ADMIN, { diagnosisFeePaise: 20_000 });
    expect(repo.jobs.get("j2")!.status).toBe("RETURNED");
    expect(repo.commands.at(-1)!.jobUpdate).toEqual({ diagnosisFeePaise: 20_000 });
  });

  it("lets an admin record a cash payment", async () => {
    repo.add({ id: "j3", status: "READY", finalAmountPaise: 99_900 });
    await service.transitionJob("j3", "PAID", ADMIN);
    expect(repo.commands[0]!.payment).toMatchObject({ kind: "cash", amountPaise: 99_900 });
  });

  it("lets an admin cancel an early job", async () => {
    repo.add({ id: "j4", status: "DIAGNOSED" });
    await service.transitionJob("j4", "CANCELLED", ADMIN, { note: "Customer took device back" });
    expect(repo.jobs.get("j4")!.status).toBe("CANCELLED");
  });
});

describe("transitionJob — rejections write nothing", () => {
  it("returns NOT_FOUND for a technician touching another technician's job", async () => {
    repo.add({ id: "j1", status: "RECEIVED", technicianId: "tech-1" });
    await expectAppError(service.transitionJob("j1", "DIAGNOSED", OTHER_TECH), "NOT_FOUND");
    expect(repo.commands).toHaveLength(0);
    expect(deferred).toHaveLength(0);
  });

  it("returns NOT_FOUND for a missing job", async () => {
    await expectAppError(service.transitionJob("nope", "DIAGNOSED", ADMIN), "NOT_FOUND");
  });

  it("rejects transitions the state machine doesn't allow", async () => {
    repo.add({ id: "j1", status: "RECEIVED" });
    await expectAppError(service.transitionJob("j1", "DELIVERED", ADMIN), "INVALID_TRANSITION");
    await expectAppError(service.transitionJob("j1", "CANCELLED", TECH), "FORBIDDEN");
    expect(repo.commands).toHaveLength(0);
  });

  it("requires the after-repair photo before READY", async () => {
    repo.add({ id: "j1", status: "IN_REPAIR", quoteAmountPaise: 10_000, hasAfterPhoto: false });
    await expectAppError(service.transitionJob("j1", "READY", TECH), "VALIDATION");
  });

  it("validates input shape (negative, fractional, unknown keys)", async () => {
    repo.add({ id: "j1", status: "DIAGNOSED" });
    await expectAppError(service.transitionJob("j1", "QUOTE_SENT", TECH, { quoteAmountPaise: -5 }), "VALIDATION");
    await expectAppError(service.transitionJob("j1", "QUOTE_SENT", TECH, { quoteAmountPaise: 10.5 }), "VALIDATION");
    // A crafted request can't smuggle extra fields (e.g. a status) through the input object.
    await expectAppError(
      service.transitionJob("j1", "QUOTE_SENT", TECH, { quoteAmountPaise: 100, status: "PAID" } as TransitionInput),
      "VALIDATION",
    );
    expect(repo.commands).toHaveLength(0);
  });

  it("returns field errors for invalid input", async () => {
    repo.add({ id: "j1", status: "DIAGNOSED" });
    await expect(service.transitionJob("j1", "QUOTE_SENT", TECH, { quoteAmountPaise: -5 })).rejects.toMatchObject({
      details: { fieldErrors: { quoteAmountPaise: [expect.any(String)] } },
    });
  });

  it("rejects unknown status values coming from untyped callers", async () => {
    repo.add({ id: "j1", status: "RECEIVED" });
    await expectAppError(service.transitionJob("j1", "FIXED" as JobStatus, ADMIN), "VALIDATION");
  });
});

describe("transitionJob — concurrency and notifications", () => {
  it("lets only one of two simultaneous identical requests win", async () => {
    repo.add({ id: "j1", status: "READY", finalAmountPaise: 50_000 });
    const results = await Promise.allSettled([
      service.transitionJob("j1", "PAID", ADMIN),
      service.transitionJob("j1", "PAID", ADMIN),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(rejected.reason).toMatchObject({ code: "CONFLICT" });
    expect(repo.commands).toHaveLength(1); // exactly one cash payment
  });

  it("notifies only after a successful write", async () => {
    repo.add({ id: "j1", status: "RECEIVED" });
    await service.transitionJob("j1", "DIAGNOSED", TECH);
    expect(jobStatusChanged).not.toHaveBeenCalled(); // deferred until after the response
    await flush();
    expect(jobStatusChanged).toHaveBeenCalledWith("j1", "DIAGNOSED");
  });

  it("never lets a failing notifier break or undo the status change", async () => {
    repo.add({ id: "j1", status: "RECEIVED" });
    jobStatusChanged.mockRejectedValueOnce(new Error("Twilio down"));
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(service.transitionJob("j1", "DIAGNOSED", TECH)).resolves.toMatchObject({ to: "DIAGNOSED" });
    await expect(flush()).resolves.toBeDefined();

    expect(repo.jobs.get("j1")!.status).toBe("DIAGNOSED");
    expect(consoleError).toHaveBeenCalledWith(expect.stringContaining("notification.unexpected"));
  });
});

describe("helpers", () => {
  it("maps staff users to actors", () => {
    expect(actorFromUser({ id: "u1", role: "ADMIN" })).toEqual({ type: "ADMIN", userId: "u1" });
    expect(actorFromUser({ id: "u2", role: "TECHNICIAN" })).toEqual({ type: "TECHNICIAN", userId: "u2" });
  });

  it("re-exports getJobProgress from the service", () => {
    expect(getJobProgress("RECEIVED")).toBe(10);
    expect(getJobProgress("DELIVERED")).toBe(100);
  });
});
