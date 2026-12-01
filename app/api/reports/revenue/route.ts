import { requireAdminApi } from "@/lib/api-auth";
import { csvResponse, paiseToRupeesString, toCsv } from "@/lib/csv";
import { parseReportRange, revenueReport } from "@/lib/services/report.service";

export async function GET(req: Request) {
  const auth = await requireAdminApi();
  if ("response" in auth) return auth.response;

  const sp = new URL(req.url).searchParams;
  const range = parseReportRange({ from: sp.get("from"), to: sp.get("to") });
  const { rows, totals } = await revenueReport(range);

  const csv = toCsv(
    ["Date", "Payments", "Cash (INR)", "Online (INR)", "Total (INR)"],
    [
      ...rows.map((r) => [r.day, r.count, paiseToRupeesString(r.cash), paiseToRupeesString(r.online), paiseToRupeesString(r.total)]),
      ["Total", totals.count, paiseToRupeesString(totals.cash), paiseToRupeesString(totals.online), paiseToRupeesString(totals.total)],
    ],
  );
  return csvResponse(`revenue-${range.from}-to-${range.to}.csv`, csv);
}
