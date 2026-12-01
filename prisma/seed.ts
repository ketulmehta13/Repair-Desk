/**
 * Demo data: 1 admin, 3 technicians, 15 customers, 40 jobs across every status,
 * with consistent timelines, payments, photos, notifications and audit rows.
 * Deterministic (seeded PRNG), so every `db:reset` produces the same shop.
 *
 * Run: npm run db:seed   (or `npm run db:reset` to wipe + migrate + seed)
 */
import "dotenv/config";
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../lib/generated/prisma/client";
import type { ActorType, DeviceType, JobStatus } from "../lib/generated/prisma/enums";
import { JOB_NUMBER_COUNTER_KEY, JOB_NUMBER_START, formatJobNumber } from "../lib/jobs/job-number";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL is not set");
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

// ─── Deterministic randomness ───────────────────────────────────────────────
let seed = 42;
function rand(): number {
  // mulberry32
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const int = (min: number, max: number) => Math.floor(rand() * (max - min + 1)) + min;
const pick = <T>(items: readonly T[]): T => items[int(0, items.length - 1)]!;
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const NOW = Date.now();

// ─── Fixtures ───────────────────────────────────────────────────────────────
const ADMIN = { name: "Ravi Patel", email: "admin@repairdesk.test", password: "Admin@123" };
const TECHNICIANS = [
  { name: "Arjun Mehta", email: "arjun@repairdesk.test", password: "Tech@123" },
  { name: "Priya Nair", email: "priya@repairdesk.test", password: "Tech@123" },
  { name: "Rahul Verma", email: "rahul@repairdesk.test", password: "Tech@123" },
];
const avatar = (name: string) => `https://api.dicebear.com/9.x/notionists/svg?seed=${encodeURIComponent(name)}&backgroundColor=eef2ff`;

const CUSTOMERS = [
  ["Aarav Sharma", "9876543210"], ["Diya Iyer", "9823456781"], ["Kabir Singh", "9812345672"],
  ["Ananya Gupta", "9898765433"], ["Vihaan Reddy", "9765432104"], ["Isha Kulkarni", "9754321095"],
  ["Rohan Desai", "9743210986"], ["Meera Joshi", "8899776657"], ["Aditya Rao", "8877665548"],
  ["Sneha Pillai", "8866554439"], ["Karan Malhotra", "7766554430"], ["Pooja Bhatt", "7755443321"],
  ["Nikhil Jain", "7744332212"], ["Tanvi Shetty", "9988776653"], ["Farhan Khan", "9977665544"],
] as const;

const DEVICES: Record<DeviceType, { brands: [string, string[]][]; problems: string[]; quote: [number, number] }> = {
  PHONE: {
    brands: [["Apple", ["iPhone 13", "iPhone 14 Pro", "iPhone 12"]], ["Samsung", ["Galaxy S23", "Galaxy A54", "Galaxy M34"]], ["OnePlus", ["11R", "Nord CE 3"]], ["Xiaomi", ["Redmi Note 12", "Poco X5"]]],
    problems: ["Cracked screen, touch not working", "Battery drains within 3 hours", "Not charging, port loose", "Water damage, phone won't turn on", "Rear camera blurry", "Speaker not working on calls"],
    quote: [800, 9000],
  },
  LAPTOP: {
    brands: [["Dell", ["Inspiron 15", "XPS 13", "Vostro 3510"]], ["HP", ["Pavilion 14", "Victus 16"]], ["Lenovo", ["ThinkPad E14", "IdeaPad Slim 3"]], ["Apple", ["MacBook Air M1", "MacBook Pro 14"]]],
    problems: ["Keyboard keys not responding", "Overheating and shutting down", "Hinge broken", "Won't boot, stuck on logo", "Display flickering", "Very slow, needs SSD upgrade"],
    quote: [1500, 18000],
  },
  TABLET: {
    brands: [["Apple", ["iPad 9th Gen", "iPad Air 5"]], ["Samsung", ["Galaxy Tab S8", "Galaxy Tab A8"]], ["Lenovo", ["Tab M10"]]],
    problems: ["Screen cracked after fall", "Battery swollen", "Charging port damaged", "Touch unresponsive in corners"],
    quote: [1200, 12000],
  },
  APPLIANCE: {
    brands: [["LG", ["Front-load washer FHM1207", "Microwave MC2846"]], ["Samsung", ["Double-door fridge RT28", "Split AC AR18"]], ["Whirlpool", ["Washer 360 Bloom"]], ["Philips", ["Mixer grinder HL7756"]]],
    problems: ["Drum not spinning", "Not cooling properly", "Makes loud noise", "Error code on display", "No power"],
    quote: [600, 8000],
  },
  OTHER: {
    brands: [["Sony", ["WH-1000XM4 headphones", "PS5 controller"]], ["JBL", ["Flip 5 speaker"]], ["Canon", ["EOS 1500D camera"]]],
    problems: ["Left side no sound", "Doesn't charge", "Buttons stuck", "Lens error"],
    quote: [400, 6000],
  },
};

// How many jobs end in each status (40 total). Every status is represented.
const STATUS_PLAN: [JobStatus, number][] = [
  ["RECEIVED", 5], ["DIAGNOSED", 4], ["QUOTE_SENT", 4], ["APPROVED", 3], ["IN_REPAIR", 5],
  ["READY", 4], ["PAID", 2], ["DELIVERED", 8], ["REJECTED", 2], ["RETURNED", 1], ["CANCELLED", 2],
];

const MAIN_PATH: JobStatus[] = ["RECEIVED", "DIAGNOSED", "QUOTE_SENT", "APPROVED", "IN_REPAIR", "READY", "PAID", "DELIVERED"];

function pathTo(status: JobStatus, variant: number): JobStatus[] {
  switch (status) {
    case "REJECTED":
      return ["RECEIVED", "DIAGNOSED", "QUOTE_SENT", "REJECTED"];
    case "RETURNED":
      return ["RECEIVED", "DIAGNOSED", "QUOTE_SENT", "REJECTED", "RETURNED"];
    case "CANCELLED":
      return variant % 2 === 0 ? ["RECEIVED", "CANCELLED"] : ["RECEIVED", "DIAGNOSED", "QUOTE_SENT", "CANCELLED"];
    default:
      return MAIN_PATH.slice(0, MAIN_PATH.indexOf(status) + 1);
  }
}

const NOTIFY_ON = new Set<JobStatus>(["RECEIVED", "QUOTE_SENT", "READY", "PAID", "DELIVERED"]);

function actorFor(to: JobStatus, paidOnline: boolean): ActorType {
  switch (to) {
    case "DIAGNOSED":
    case "QUOTE_SENT":
    case "IN_REPAIR":
    case "READY":
      return "TECHNICIAN";
    case "APPROVED":
    case "REJECTED":
      return "CUSTOMER";
    case "PAID":
      return paidOnline ? "SYSTEM" : "ADMIN";
    default:
      return "ADMIN";
  }
}

const roundTo50 = (rupees: number) => Math.round(rupees / 50) * 50;

async function main() {
  console.log("Seeding RepairDesk…");

  // Wipe in FK-safe order so the seed is re-runnable.
  await db.$transaction([
    db.auditLog.deleteMany(),
    db.notification.deleteMany(),
    db.payment.deleteMany(),
    db.jobEvent.deleteMany(),
    db.jobPhoto.deleteMany(),
    db.job.deleteMany(),
    db.customer.deleteMany(),
    db.otpCode.deleteMany(),
    db.webhookEvent.deleteMany(),
    db.counter.deleteMany(),
    db.user.deleteMany(),
  ]);

  const admin = await db.user.create({
    data: {
      name: ADMIN.name,
      email: ADMIN.email,
      passwordHash: await bcrypt.hash(ADMIN.password, 12),
      role: "ADMIN",
      avatarUrl: avatar(ADMIN.name),
      createdAt: new Date(NOW - 120 * DAY),
    },
  });

  const techs = [];
  for (const t of TECHNICIANS) {
    techs.push(
      await db.user.create({
        data: {
          name: t.name,
          email: t.email,
          passwordHash: await bcrypt.hash(t.password, 12),
          role: "TECHNICIAN",
          avatarUrl: avatar(t.name),
          createdAt: new Date(NOW - 100 * DAY),
        },
      }),
    );
  }

  const customers = [];
  for (const [i, [name, phone]] of CUSTOMERS.entries()) {
    customers.push(
      await db.customer.create({
        data: {
          name,
          phone,
          email: i % 3 === 0 ? `${name.split(" ")[0]!.toLowerCase()}@example.com` : null,
          createdAt: new Date(NOW - (90 - i) * DAY),
        },
      }),
    );
  }

  const statuses = STATUS_PLAN.flatMap(([s, n]) => Array.from({ length: n }, (_, v) => ({ status: s, variant: v })));
  const deviceTypes: DeviceType[] = ["PHONE", "PHONE", "PHONE", "LAPTOP", "LAPTOP", "TABLET", "APPLIANCE", "OTHER"];

  let seq = JOB_NUMBER_START;
  for (const [index, { status, variant }] of statuses.entries()) {
    seq += 1;
    const deviceType = pick(deviceTypes);
    const spec = DEVICES[deviceType];
    const [brand, models] = pick(spec.brands);
    const customer = customers[index % customers.length]!;
    // Leave two fresh intakes unassigned so the "Unassigned" state is visible.
    const technician = status === "RECEIVED" && variant < 2 ? null : techs[index % techs.length]!;
    const path = pathTo(status, variant);

    // Closed jobs are older; open jobs are recent. Keep the full timeline in the past.
    const closed = ["DELIVERED", "RETURNED", "CANCELLED"].includes(status);
    const deliveredToday = status === "DELIVERED" && variant < 2;
    const ageDays = deliveredToday ? int(2, 5) : closed ? int(4, 40) : status === "RECEIVED" ? int(0, 2) : int(1, 12);
    const createdAt = new Date(NOW - ageDays * DAY - int(1, 8) * HOUR);
    const span = Math.max(NOW - createdAt.getTime() - HOUR, HOUR);
    const step = span / path.length;

    const quoteRupees = roundTo50(int(spec.quote[0], spec.quote[1]));
    const hasQuote = path.includes("QUOTE_SENT");
    const paidOnline = rand() < 0.7;

    const timestamps = path.map((_, i) => new Date(createdAt.getTime() + Math.floor(i * step + rand() * step * 0.5)));
    const at = (s: JobStatus) => timestamps[path.indexOf(s)];

    // A couple of payments land "today" so the revenue KPI isn't empty in the demo.
    if (status === "PAID" || deliveredToday) {
      timestamps[path.indexOf("PAID")] = new Date(NOW - int(1, 3) * HOUR);
      if (deliveredToday) timestamps[path.indexOf("DELIVERED")] = new Date(NOW - 30 * 60 * 1000);
    }

    const job = await db.job.create({
      data: {
        jobNumber: formatJobNumber(seq),
        customerId: customer.id,
        technicianId: technician?.id ?? null,
        deviceType,
        brand,
        model: pick(models),
        serialOrImei: deviceType === "PHONE" ? String(int(100000000, 999999999)) + String(int(100000, 999999)) : `SN${int(10000000, 99999999)}`,
        problemDescription: pick(spec.problems),
        accessoriesReceived: pick([null, "Charger", "Charger, cover", "Box and cable", "None"]),
        status,
        diagnosisNotes: path.includes("DIAGNOSED") ? "Inspected device; fault confirmed. Replacement part required." : null,
        quoteAmountPaise: hasQuote ? quoteRupees * 100 : null,
        finalAmountPaise: path.includes("READY") ? quoteRupees * 100 : null,
        diagnosisFeePaise: status === "RETURNED" ? 20000 : null,
        trackingToken: randomBytes(24).toString("base64url"),
        expectedReadyAt: new Date(createdAt.getTime() + 3 * DAY),
        quoteSentAt: at("QUOTE_SENT") ?? null,
        readyAt: at("READY") ?? null,
        deliveredAt: at("DELIVERED") ?? null,
        createdAt,
        updatedAt: timestamps.at(-1)!,
      },
    });

    // Timeline + audit trail: one row per transition.
    for (const [i, to] of path.entries()) {
      const actorType = i === 0 ? "ADMIN" : actorFor(to, paidOnline);
      const actorId = actorType === "ADMIN" ? admin.id : actorType === "TECHNICIAN" ? technician?.id ?? admin.id : null;
      const createdAtEvent = timestamps[i]!;
      await db.jobEvent.create({
        data: {
          jobId: job.id,
          fromStatus: i === 0 ? null : path[i - 1]!,
          toStatus: to,
          actorType,
          actorId,
          note: to === "QUOTE_SENT" ? `Quote ₹${quoteRupees.toLocaleString("en-IN")}` : null,
          createdAt: createdAtEvent,
        },
      });
      await db.auditLog.create({
        data: {
          actorId: actorType === "ADMIN" || actorType === "TECHNICIAN" ? actorId : null,
          action: i === 0 ? "job.created" : "job.status_changed",
          entity: "Job",
          entityId: job.id,
          metadata: i === 0 ? { jobNumber: job.jobNumber } : { from: path[i - 1], to, actorType },
          createdAt: createdAtEvent,
        },
      });
      if (NOTIFY_ON.has(to)) {
        await db.notification.create({
          data: { jobId: job.id, template: `job_${to.toLowerCase()}`, status: "SENT", createdAt: createdAtEvent },
        });
      }
    }

    if (path.includes("READY")) {
      const paidAt = at("PAID") ?? null;
      await db.payment.create({
        data: {
          jobId: job.id,
          amountPaise: quoteRupees * 100,
          method: paidOnline || !paidAt ? "ONLINE" : "CASH",
          status: paidAt ? "PAID" : "CREATED",
          razorpayPaymentLinkId: paidOnline || !paidAt ? `plink_seed${seq}` : null,
          razorpayPaymentId: paidAt && paidOnline ? `pay_seed${seq}` : null,
          paidAt,
          createdAt: at("READY")!,
        },
      });
    }

    await db.jobPhoto.create({
      data: {
        jobId: job.id,
        type: "BEFORE",
        url: `https://picsum.photos/seed/${job.jobNumber}-before/640/480`,
        uploadedById: admin.id,
        createdAt,
      },
    });
    if (path.includes("READY") && technician) {
      await db.jobPhoto.create({
        data: {
          jobId: job.id,
          type: "AFTER",
          url: `https://picsum.photos/seed/${job.jobNumber}-after/640/480`,
          uploadedById: technician.id,
          createdAt: at("READY")!,
        },
      });
    }
  }

  await db.counter.create({ data: { key: JOB_NUMBER_COUNTER_KEY, value: seq } });

  const counts = await db.job.groupBy({ by: ["status"], _count: { _all: true }, orderBy: { status: "asc" } });
  console.log(`\nCreated ${statuses.length} jobs (${formatJobNumber(JOB_NUMBER_START + 1)} … ${formatJobNumber(seq)}):`);
  for (const c of counts) console.log(`  ${c.status.padEnd(11)} ${c._count._all}`);

  console.log("\nDemo logins:");
  console.log(`  Admin       ${ADMIN.email} / ${ADMIN.password}`);
  for (const t of TECHNICIANS) console.log(`  Technician  ${t.email} / ${t.password}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
