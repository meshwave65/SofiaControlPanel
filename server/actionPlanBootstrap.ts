import * as db from "./db";
import { generateAndPersistMissionActionPlan } from "./actionPlanService";

export type ActionPlanBootstrapResult = {
  scanned: number;
  eligible: number;
  generated: number;
  reused: number;
  skipped: number;
  failed: number;
};

let reconciliationPromise: Promise<ActionPlanBootstrapResult> | null = null;

/**
 * Bootstraps ACTION_PLAN generation for paused root missions that already have
 * a validated TR but have not yet received an executor. This closes the
 * pre-dispatch gap where a DRAFT ACTION_PLAN would otherwise block the first
 * agent execution that was supposed to generate the plan.
 */
export async function reconcilePausedMissionActionPlans(): Promise<ActionPlanBootstrapResult> {
  if (reconciliationPromise) return reconciliationPromise;

  reconciliationPromise = (async () => {
    const result: ActionPlanBootstrapResult = {
      scanned: 0,
      eligible: 0,
      generated: 0,
      reused: 0,
      skipped: 0,
      failed: 0,
    };

    const [tasks, pausedStatusId] = await Promise.all([
      db.getAllTasksGlobal(),
      db.getTaskStatusIdByName("PAUSED"),
    ]);
    const candidates = tasks.filter((task) =>
      task.parentTaskId === null
      && task.statusId === pausedStatusId
      && task.agentId === null
      && task.manusTaskId === null
      && (task.manusStatus === null || task.manusStatus === "awaiting_execution_governance")
    );

    result.scanned = candidates.length;
    for (const mission of candidates) {
      try {
        if (!await db.hasValidatedMissionTR(mission.id)) {
          result.skipped++;
          continue;
        }

        result.eligible++;
        const actionPlan = await generateAndPersistMissionActionPlan({
          missionTaskId: mission.id,
          ownerId: mission.createdBy,
        });
        if (actionPlan.generated) {
          result.generated++;
          console.log(
            `[ActionPlanBootstrap] ACTION_PLAN v${actionPlan.version} gerado para ${mission.missionKey ?? mission.id}.`,
          );
        } else if (actionPlan.reused) {
          result.reused++;
        } else {
          result.skipped++;
        }
      } catch (error) {
        result.failed++;
        console.error(
          `[ActionPlanBootstrap] Falha ao reconciliar ${mission.missionKey ?? mission.id}:`,
          error instanceof Error ? error.message : error,
        );
      }
    }

    return result;
  })().finally(() => {
    reconciliationPromise = null;
  });

  return reconciliationPromise;
}
