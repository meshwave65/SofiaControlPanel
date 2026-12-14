import * as db from "./db";
import { syncActiveManusConversations, syncAllAgentCredits, syncAwaitingChildTaskMissions, syncCompletedManusTaskReports, syncDispatchedManusTasks, syncRunningManusTasks } from "./manusExecutionService";
import { SofiaOrchestrator } from "./sofiaOrchestrator";

/**
 * Sistema de Heartbeat e Monitoramento
 * 
 * Responsável por:
 * 1. Monitorar agentes e detectar timeouts
 * 2. Gerar relatórios de contexto periodicamente
 * 3. Monitorar execuções Manus e recuperar tarefas interrompidas
 */

let heartbeatInterval: NodeJS.Timeout | null = null;
let heartbeatCycleInProgress = false;
let creditCheckInterval: NodeJS.Timeout | null = null;
let agentPoolInterval: NodeJS.Timeout | null = null;
let conversationSyncInterval: NodeJS.Timeout | null = null;

/**
 * Inicia o sistema de heartbeat
 * Verifica execuções a cada 30 segundos e atualiza créditos a cada 5 minutos
 */
export async function startHeartbeatSystem() {
  console.log("[Heartbeat] Sistema iniciado");
  void db.backfillMissionDocumentsToStorage(50).then((result) => {
    if (result.persisted > 0 || result.errors.length > 0) {
      console.log(`[Heartbeat] Migração de documentos para Storage: ${result.persisted}/${result.scanned} persistido(s), ${result.errors.length} erro(s).`);
    }
  }).catch((error) => {
    console.error("[Heartbeat] Falha na migração histórica de documentos para Storage:", error);
  });
  void SofiaOrchestrator.refreshAgentEligibilityPool().catch((error) => {
    console.error("[Heartbeat] Falha ao montar o inventário inicial de agentes elegíveis:", error);
  });
  agentPoolInterval = setInterval(async () => {
    try {
      await SofiaOrchestrator.refreshAgentEligibilityPool();
    } catch (error) {
      console.error("[Heartbeat] Erro ao atualizar inventário de agentes elegíveis:", error);
    }
  }, 60000);

  // Sincronizar conversas Manus continuamente, sem depender da tela aberta.
  void syncActiveManusConversations().catch((error) => {
    console.error("[Heartbeat] Falha na sincronização inicial das conversas Manus:", error);
  });
  conversationSyncInterval = setInterval(async () => {
    try {
      await syncActiveManusConversations();
    } catch (error) {
      console.error("[Heartbeat] Erro na sincronização contínua das conversas Manus:", error);
    }
  }, 5000);

  // Verificar agentes offline a cada 30 segundos
  heartbeatInterval = setInterval(async () => {
    if (heartbeatCycleInProgress) return;
    heartbeatCycleInProgress = true;
    try {
      await checkAgentStatus();
      await recoverProgressTasksWaitingForAgent();
      const releaseResult = await db.releaseReadyMissionActionPlanUnits();
      if (releaseResult.released > 0 || releaseResult.blocked > 0) {
        console.log(`[Heartbeat] ACTION_PLAN release: ${releaseResult.released} liberada(s), ${releaseResult.blocked} aguardando dependências/gates.`);
      }
      await syncDispatchedManusTasks();
      await syncRunningManusTasks();
      await SofiaOrchestrator.resumeCreditBlockedTasks();
      await SofiaOrchestrator.recoverInterruptedTasksFromUnavailableAgents();
      await dispatchWaitingTasks();
    } catch (error) {
      console.error("[Heartbeat] Erro ao verificar status:", error);
    } finally {
      heartbeatCycleInProgress = false;
    }
  }, 30000); // 30 segundos

  // Atualizar saldo de todos os agentes e reconciliar entregas a cada 5 minutos
  creditCheckInterval = setInterval(async () => {
    try {
      try {
        const storageBackfill = await db.backfillMissionDocumentsToStorage(50);
        if (storageBackfill.persisted > 0 || storageBackfill.errors.length > 0) {
          console.log(`[Heartbeat] Migração de documentos para Storage: ${storageBackfill.persisted}/${storageBackfill.scanned} persistido(s), ${storageBackfill.errors.length} erro(s).`);
        }
      } catch (storageError) {
        console.error("[Heartbeat] Migração documental no Storage falhou; monitor de créditos continuará:", storageError);
      }
      await syncAllAgentCredits();
      await syncAwaitingChildTaskMissions();
      // A task can become DONE in the preceding poll; recover its final report
      // on the same lifecycle loop, with the service's idempotency guard.
      await syncCompletedManusTaskReports();
    } catch (error) {
      console.error("[Heartbeat] Erro ao verificar créditos:", error);
    }
  }, 300000); // 5 minutos
}

/**
 * Para o sistema de heartbeat
 */
export function stopHeartbeatSystem() {
  if (heartbeatInterval) clearInterval(heartbeatInterval);
  if (creditCheckInterval) clearInterval(creditCheckInterval);
  if (agentPoolInterval) clearInterval(agentPoolInterval);
  if (conversationSyncInterval) clearInterval(conversationSyncInterval);
  console.log("[Heartbeat] Sistema parado");
}

/**
 * Verifica o status dos agentes e marca como offline se não houver heartbeat
 */
async function checkAgentStatus() {
  try {
    const agents = await db.getAllAgentsGlobal();
    const now = new Date();
    const timeoutThreshold = 5 * 60 * 1000; // 5 minutos

    for (const agent of agents) {
      if (agent.status === "online" && agent.lastHeartbeat) {
        const lastHeartbeatTime = new Date(agent.lastHeartbeat).getTime();
        const timeSinceHeartbeat = now.getTime() - lastHeartbeatTime;

        if (timeSinceHeartbeat > timeoutThreshold) {
          // Agente offline - atualizar status
          await db.updateAgentStatus(agent.id, "offline");
          await db.removeAgentFromEligibilityPool(agent.id);

          // Registrar atividade
          const eventType = await db.getOrCreateActivityEventType("timeout");
          await db.createActivityLog({
            agentId: agent.id,
            eventTypeId: eventType.id,
            details: `Agente offline por timeout (${Math.round(timeSinceHeartbeat / 1000)}s sem heartbeat)`,
          });

          console.log(`[Heartbeat] Agente ${agent.name} marcado como offline`);
        }
      }
    }
  } catch (error) {
    console.error("[Heartbeat] Erro em checkAgentStatus:", error);
  }
}

/**
 * Verifica se há missões pendentes aguardando um agente livre ou saldo.
 * Não reabre tarefas STAGED antigas: somente as que já foram marcadas como aguardando.
 */
/**
 * A STAGED task marked dispatch_pending has not yet been claimed by the
 * orchestrator. Waiting states are retried when agent availability/credits
 * change. The atomic claim inside startTask() makes duplicate callbacks safe.
 */
export function isDispatchRetryCandidate(manusStatus: string | null | undefined): boolean {
  return manusStatus === "dispatch_pending"
    || manusStatus === "waiting_for_github_sync" // Legacy marker; no longer requires GitHub.
    || manusStatus === "waiting_for_available_agent"
    || manusStatus === "waiting_for_pinned_agent";
}

export function isDispatchHeartbeatCandidate(task: {
  manusStatus?: string | null;
}): boolean {
  // waiting_for_github_sync is a legacy marker. GitHub is no longer part of dispatch.
  return isDispatchRetryCandidate(task.manusStatus)
    || task.manusStatus === "waiting_for_github_sync";
}

/**
 * A legacy inconsistency can leave a leaf task in PROGRESS while it is still
 * waiting for an agent. Only explicit agent-wait states without a Manus ID
 * are recoverable; dispatch_pending is excluded because its external outcome
 * may be ambiguous.
 */
export function isProgressAgentWaitRecoveryCandidate(
  task: { statusId: number; manusTaskId?: string | null; manusStatus?: string | null },
  progressStatusId: number,
): boolean {
  return task.statusId === progressStatusId
    && !task.manusTaskId
    && (task.manusStatus === "waiting_for_available_agent"
      || task.manusStatus === "waiting_for_pinned_agent");
}

async function recoverProgressTasksWaitingForAgent() {
  try {
    const progressStatusId = await db.getTaskStatusIdByName("PROGRESS");
    const stagedStatusId = await db.getTaskStatusIdByName("STAGED");
    const candidates = (await db.getAllTasksGlobal())
      .filter((task) => isProgressAgentWaitRecoveryCandidate(task, progressStatusId));

    for (const task of candidates) {
      try {
        const hasChildren = (await db.getTasksByParentId(task.id)).length > 0;
        if (hasChildren) continue;

        const requeued = await db.requeueProgressTaskWaitingForAgent(
          task.id,
          progressStatusId,
          stagedStatusId,
        );
        if (requeued) {
          console.log(`[Heartbeat] Tarefa ${task.id} recuperada de PROGRESS para STAGED (aguardava agente, sem execução Manus).`);
        }
      } catch (error) {
        console.warn(`[Heartbeat] Falha ao recuperar tarefa aguardando agente ${task.id}:`, error instanceof Error ? error.message : error);
      }
    }
  } catch (error) {
    console.error("[Heartbeat] Erro ao recuperar tarefas PROGRESS aguardando agente:", error);
  }
}

async function dispatchWaitingTasks() {
  try {
    const stagedStatusId = await db.getTaskStatusIdByName("STAGED");
    const tasks = (await db.getAllTasksGlobal()).filter((task) =>
      task.statusId === stagedStatusId
      && isDispatchHeartbeatCandidate(task)
    );

    for (const task of tasks) {
      try {
        // ACTION_PLAN leaf tasks require the persisted unit idempotency key.
        // Use the same authorization lookup as the internal dispatch callback;
        // never fall back to an unkeyed startTask call for approved units.
        const authorization = await db.inspectTaskDispatchAuthorization(task.id);
        if (!authorization.authorized) {
          console.warn(
            `[Heartbeat] Despacho da tarefa ${task.id} bloqueado pela governança: ${authorization.reason ?? "autorização não comprovada"}.`,
          );
          continue;
        }
        await SofiaOrchestrator.startTask(
          task.id,
          authorization.idempotencyKey ?? undefined,
        );
      } catch (error) {
        console.warn(`[Heartbeat] Falha ao retomar missão aguardando ${task.id}:`, error instanceof Error ? error.message : error);
      }
    }
  } catch (error) {
    console.error("[Heartbeat] Erro ao despachar missões aguardando:", error);
  }
}

/**
 * Agenda uma tarefa para execução em horário específico
 * Útil para tarefas agendadas de agentes
 */
export async function scheduleTask(
  agentId: number,
  taskId: number,
  cronExpression: string,
  description: string
) {
  try {
    const scheduled = await db.createScheduledTask({
      agentId,
      taskId,
      nextRun: new Date(),
    });

    console.log(`[Heartbeat] Tarefa agendada: ${description}`);
    return scheduled;
  } catch (error) {
    console.error("[Heartbeat] Erro ao agendar tarefa:", error);
    throw error;
  }
}

/**
 * Executa tarefas agendadas que venceram
 */
export async function executeScheduledTasks() {
  try {
    const now = new Date();
    const activeTasks = await db.getActiveScheduledTasks();

    // Placeholder: scheduledTasks table não foi criada no schema
    // Em produção, este código executaria tarefas agendadas
    if (activeTasks.length > 0) {
      console.log(`[Heartbeat] ${activeTasks.length} tarefas agendadas ativas (placeholder)`);
    }
  } catch (error) {
    console.error("[Heartbeat] Erro ao executar tarefas agendadas:", error);
  }
}
