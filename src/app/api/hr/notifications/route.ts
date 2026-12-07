import { NextResponse } from "next/server";
import { listPendingHrNotifications, toRhApiError } from "@/lib/hr/notifications/server";
import { listOrgChartAdjustments } from "@/lib/rh/org-chart-server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const [notifications, orgChartPeople] = await Promise.all([
      listPendingHrNotifications(),
      listOrgChartAdjustments().catch((error) => {
        console.error("[hr/notifications] organograma:", error);
        return [];
      }),
    ]);
    return NextResponse.json({ notifications, orgChartAdjustments: orgChartPeople.length, orgChartPeople });
  } catch (error) {
    const apiError = toRhApiError(error);
    return NextResponse.json(apiError.body, { status: apiError.status });
  }
}
