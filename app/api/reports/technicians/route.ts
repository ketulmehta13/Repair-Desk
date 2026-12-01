import { requireAdminApi } from "@/lib/api-auth";
import { csvResponse, paiseToRupeesString, toCsv } from "@/lib/csv";
import { parseReportRange, technicianReport } from "@/lib/services/report.service";

export async function GET(req: Request) {
  const auth = await requireAdminApi();
  if ("response" in auth) return auth.response;

  const sp = new URL(req.url).searchParams;
  const range = parseReportRange({ from: sp.get("from"), to: sp.get("to") });
  const rows = await technicianReport(range);

  const csv = toCsv(
    ["Technician", "Status", "Jobs completed", "Revenue (INR)", "Avg repair days", "Open now"],
    rows.map((r) => [r.name, r.isActive ? "Active" : "Inactive", r.completed, paiseToRupeesString(r.revenuePaise), r.avgRepairDays ?? "", r.openNow]),
  );
  return csvResponse(`technicians-${range.from}-to-${range.to}.csv`, csv);
}
