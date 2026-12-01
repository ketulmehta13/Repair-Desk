import { requireAdminApi } from "@/lib/api-auth";
import { csvResponse, paiseToRupeesString, toCsv } from "@/lib/csv";
import { formatDate, toShopDateInput } from "@/lib/format";
import { statusLabel } from "@/lib/jobs/status";
import { logger } from "@/lib/logger";
import { exportJobs, jobListParamsSchema } from "@/lib/services/job-query.service";

// CSV of the jobs list with the same tab / search / filters the admin is looking at.
export async function GET(req: Request) {
  const auth = await requireAdminApi();
  if ("response" in auth) return auth.response;

  const sp = new URL(req.url).searchParams;
  const params = jobListParamsSchema.parse({
    tab: sp.get("tab") ?? undefined,
    q: sp.get("q") ?? undefined,
    page: 1,
    tech: sp.get("tech") ?? undefined,
    from: sp.get("from") ?? undefined,
    to: sp.get("to") ?? undefined,
  });
  const jobs = await exportJobs(params);
  logger.info("export.jobs", { actorId: auth.admin.id, rows: jobs.length });

  const csv = toCsv(
    ["Job", "Status", "Received", "Customer", "Phone", "Device type", "Brand", "Model", "Serial/IMEI", "Problem", "Technician", "Quote (INR)", "Final (INR)", "Paid (INR)", "Expected ready", "Delivered"],
    jobs.map((j) => [
      j.jobNumber,
      statusLabel(j.status),
      formatDate(j.createdAt),
      j.customer.name,
      j.customer.phone,
      j.deviceType,
      j.brand,
      j.model,
      j.serialOrImei,
      j.problemDescription,
      j.technician?.name ?? "Unassigned",
      j.quoteAmountPaise !== null ? paiseToRupeesString(j.quoteAmountPaise) : "",
      j.finalAmountPaise !== null ? paiseToRupeesString(j.finalAmountPaise) : "",
      paiseToRupeesString(j.payments.reduce((s, p) => s + p.amountPaise, 0)),
      j.expectedReadyAt ? formatDate(j.expectedReadyAt) : "",
      j.deliveredAt ? formatDate(j.deliveredAt) : "",
    ]),
  );
  return csvResponse(`repairdesk-jobs-${toShopDateInput(new Date())}.csv`, csv);
}
