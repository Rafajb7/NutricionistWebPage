import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth/require-session";
import { publicMakingWeightPlan } from "@/lib/making-weight-plan";
import { listMakingWeightPlans } from "@/lib/google/nutrition-management";
import { listCompetitionEventsForUser } from "@/lib/google/calendar";
import { todayIsoDate } from "@/lib/finance/calculations";
import { logError } from "@/lib/logger";
import { listPeakModeDailyLogsForUser } from "@/lib/google/sheets";
import { publicMakingWeightTracking } from "@/lib/making-weight-tracking";
import { addDaysToDateString } from "@/lib/competition-mode";

export async function GET() {
  const auth = await requireSession();
  if (!auth.session) return auth.response;
  try {
    const [plans, competitions, logs] = await Promise.all([
      listMakingWeightPlans(auth.session.username),
      listCompetitionEventsForUser(auth.session.username, {
        includePast: true,
      }),
      listPeakModeDailyLogsForUser(auth.session.username),
    ]);
    const today = todayIsoDate();
    const normalize = (value: string) => value.trim().replace(/^@/, "").toLowerCase();
    const ownLogs = logs.filter((row) => normalize(row.usuario) === normalize(auth.session.username));
    return NextResponse.json({
      plans: plans
        .filter((p) => competitions.some((c) => c.id === p.plan.competitionId))
        .map((p) => {
          const competition = competitions.find((c) => c.id === p.plan.competitionId)!;
          const weighInDate = competition.weighInDate || competition.date;
          const startDate = p.plan.startDate || competition.trackingStartDate || addDaysToDateString(weighInDate, -21);
          const throughDate = weighInDate < today ? weighInDate : today;
          return {
            ...publicMakingWeightPlan(p, today),
            competition,
            tracking: publicMakingWeightTracking(ownLogs, startDate, throughDate),
          };
        }),
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    logError("Failed to load athlete Making Weight", { error });
    return NextResponse.json(
      { error: "No se pudo cargar tu preparación de competición." },
      { status: 500 },
    );
  }
}

export async function POST(_req: Request) {
  const auth = await requireSession();
  if (!auth.session) return auth.response;
  return NextResponse.json(
    {
      error:
        "El cuestionario inicial ya no se utiliza. Tu nutricionista parte de tu última revisión y del plan enviado.",
    },
    { status: 410 },
  );
}
