import * as db from "./db";
import { ENV } from "./_core/env";
import { Task } from "../drizzle/schema";
import { createManusTask, getManusCheckpoint, prepareManusTaskPayload, sendManusMessage, syncAgentCredits } from "./manusExecutionService";
import { mirrorMissionToGitHub } from "./githubMissionMirror";

/**
 * Sofia Orchestrator v1.0
 * Lógica central para orquestração de agentes e decomposição de tarefas.
 */

// Nomes estáveis do lookup; os IDs são gerados pelo banco e devem ser consultados.
const STATUS_STAGED = "STAGED";
const STATUS_PROGRESS = "PROGRESS";
const STATUS_DONE = "DONE";

// A periodic inventory snapshot avoids querying every external agent for each mission.
type AgentEligibilityPool = {
  refreshedAt: number;
  totalAgents: number;
  eligibleAgentIds: number[];
  reservedAgentIdsByTask: Map<number, number>;
};
const agentEligibilityPools = new Map<number, AgentEligibilityPool>();
let agentPoolRefreshPromise: Promise<void> | null = null;
let systemPoolOwnerIdCache: number | null = null;

/** The dispatcher never re-sorts or scans the pool: it takes the first ID. */
export function selectFirstEligibleAgentId(eligibleAgentIds: number[]): number | null {
  return eligibleAgentIds[0] ?? null;
}

async function syncTaskMirror(taskId: number) {
  try {
    await mirrorMissionToGitHub(taskId);
  } catch (error) {
    console.error(`[Orchestrator] GitHub mission mirror failed for task ${taskId}:`, error);
  }
}

export class SofiaOrchestrator {
  static async refreshAgentEligibilityPool() {
    if (agentPoolRefreshPromise) return agentPoolRefreshPromise;
    agentPoolRefreshPromise = (async () => {
      const [agents, tasks] = await Promise.all([db.getAllAgentsGlobal(), db.getAllTasksGlobal()]);
      const [progressStatusId, dispatchedStatusId, stagedStatusId] = await Promise.all([
        db.getTaskStatusIdByName(STATUS_PROGRESS),
        db.getTaskStatusIdByName("DISPATCHED"),
        db.getTaskStatusIdByName(STATUS_STAGED),
      ]);
      // A ciphertext being present is not proof that the API credential can be
      // decrypted with the currently configured encryption key. Validate locally
      // before putting an agent in the dispatch pool; never send a task to an
      // agent whose credential cannot be recovered.
      const credentialReadyAgentIds = new Set<number>();
      await Promise.all((agents as any[]).map(async (agent) => {
        try {
          const credentials = await db.getManusCredentialsForAgent(Number(agent.id));
          if (credentials?.manusToken) credentialReadyAgentIds.add(Number(agent.id));
        } catch (error) {
          console.warn(
            `[AgentPool] Agente ${agent.id} excluído: credencial Manus não pôde ser descriptografada.`,
          );
        }
      }));
      const busyAgentIds = new Set<number>(tasks
        .filter((task: any) => [progressStatusId, dispatchedStatusId].includes(task.statusId) && task.agentId != null)
        .map((task: any) => Number(task.agentId)));
      const reservedTasks = tasks.filter((task: any) => task.statusId === stagedStatusId && task.agentId != null);
      const reservedAgentIds = new Set<number>(reservedTasks.map((task: any) => Number(task.agentId)));
      const platformOwnerOpenId = ENV.ownerOpenId || process.env.OWNER_OPEN_ID;
      const platformOwner = platformOwnerOpenId ? await db.getUserByOpenId(platformOwnerOpenId) : null;
      const systemPoolOwnerId = platformOwner?.id ?? null;
      systemPoolOwnerIdCache = systemPoolOwnerId;
      const byOwner = new Map<number, any[]>();
      for (const agent of agents as any[]) {
        const ownerId = Number(agent.ownerId);
        const ownerAgents = byOwner.get(ownerId) ?? [];
        ownerAgents.push(agent);
        byOwner.set(ownerId, ownerAgents);
      }
      const refreshedAt = Date.now();
      agentEligibilityPools.clear();
      for (const [ownerId, ownerAgents] of Array.from(byOwner.entries())) {
        const eligible = ownerAgents.filter((agent: any) => {
          const credits = agent.creditsRemaining == null ? null : Number(agent.creditsRemaining);
          return agent.status === "online" && agent.connectionStatus === "connected"
            && Boolean(agent.manusToken) && credentialReadyAgentIds.has(Number(agent.id))
            && credits !== null && Number.isFinite(credits) && credits > 0
            && !agent.dispatchBusy && !busyAgentIds.has(Number(agent.id))
            && !reservedAgentIds.has(Number(agent.id));
        });
        eligible.sort((left: any, right: any) => {
          const delta = Number(right.creditsRemaining) - Number(left.creditsRemaining);
          if (delta !== 0) return delta;
          const leftUpdated = left.creditsUpdatedAt ? new Date(left.creditsUpdatedAt).getTime() : Number.NEGATIVE_INFINITY;
          const rightUpdated = right.creditsUpdatedAt ? new Date(right.creditsUpdatedAt).getTime() : Number.NEGATIVE_INFINITY;
          return leftUpdated - rightUpdated || Number(left.id) - Number(right.id);
        });
        const byId = new Map<number, any>(ownerAgents.map((agent: any) => [Number(agent.id), agent]));
        const reservedAgentIdsByTask = new Map<number, number>();
        for (const task of reservedTasks) {
          const taskPoolOwnerId = task.creatorType === "system"
            ? (task.ownerUserId ?? systemPoolOwnerId)
            : (task.ownerUserId ?? task.createdBy);
          if (taskPoolOwnerId == null || Number(taskPoolOwnerId) !== ownerId) continue;
          const id = Number(task.agentId), agent = byId.get(id);
          const credits = agent?.creditsRemaining == null ? null : Number(agent.creditsRemaining);
          const canHonor = Boolean(agent) && agent.status === "online"
            && agent.connectionStatus === "connected" && Boolean(agent.manusToken)
            && credentialReadyAgentIds.has(id)
            && credits !== null && Number.isFinite(credits) && credits > 0
            && !agent.dispatchBusy && !busyAgentIds.has(id);
          if (canHonor) reservedAgentIdsByTask.set(Number(task.id), id);
        }
        agentEligibilityPools.set(ownerId, { refreshedAt, totalAgents: ownerAgents.length,
          eligibleAgentIds: eligible.map((agent: any) => Number(agent.id)), reservedAgentIdsByTask });
      }
      const count = Array.from(agentEligibilityPools.values()).reduce((sum, pool) => sum + pool.eligibleAgentIds.length, 0);
      console.log(`[AgentPool] Inventário atualizado: ${agents.length} agentes; ${count} elegíveis.`);
    })().finally(() => { agentPoolRefreshPromise = null; });
    return agentPoolRefreshPromise;
  }

  static async getEligibleAgentIds(ownerId: number, taskId?: number) {
    // The pool refresh timer is the only periodic database inventory read.
    // Dispatch consumes the in-memory snapshot and does not refresh/reselect agents.
    if (!agentEligibilityPools.has(ownerId)) await this.refreshAgentEligibilityPool();
    const current = agentEligibilityPools.get(ownerId);
    if (!current) return [];
    const ids = [...current.eligibleAgentIds];
    const reservedId = taskId == null ? undefined : current.reservedAgentIdsByTask.get(taskId);
    if (reservedId != null && !ids.includes(reservedId)) ids.push(reservedId);
    return ids;
  }

  static async getAgentPoolOwnerId(task: Pick<Task, "creatorType" | "createdBy" | "ownerUserId">) {
    if (task.creatorType !== "system") return task.ownerUserId ?? task.createdBy;
    if (task.ownerUserId != null) return task.ownerUserId;
    if (systemPoolOwnerIdCache == null) {
      await this.refreshAgentEligibilityPool();
    }
    if (systemPoolOwnerIdCache != null) return systemPoolOwnerIdCache;

    const ownerOpenId = ENV.ownerOpenId || process.env.OWNER_OPEN_ID;
    if (!ownerOpenId) {
      throw new Error("OWNER_OPEN_ID não está configurado; não é possível resolver a conta proprietária do pool sistêmico.");
    }
    throw new Error("A conta definida em OWNER_OPEN_ID não foi encontrada; o despacho sistêmico foi bloqueado.");
  }

  static markAgentUnavailable(agentId: number | null | undefined) {
    if (agentId == null) return;
    agentEligibilityPools.forEach((pool) => {
      pool.eligibleAgentIds = pool.eligibleAgentIds.filter((id: number) => id !== Number(agentId));
      pool.reservedAgentIdsByTask.forEach((reservedId, taskId) => {
        if (reservedId === Number(agentId)) pool.reservedAgentIdsByTask.delete(taskId);
      });
    });
  }
  static async resumeCreditBlockedTasks() {
    const waiting = (await db.getAllTasksGlobal()).filter((task) => task.manusStatus === "waiting_credit" && task.agentId);
    const progressStatusId = await db.getTaskStatusIdByName(STATUS_PROGRESS);
    const results: Array<{ taskId: number; action: string; agentId: number }> = [];
    for (const task of waiting) {
      const dispatchAuthorization = await db.inspectTaskDispatchAuthorization(task.id);
      if (!dispatchAuthorization.authorized) {
        console.warn(`[Orchestrator] Retomada bloqueada para tarefa ${task.id}: ${dispatchAuthorization.reason ?? "unidade ACTION_PLAN sem autorização vigente"}.`);
        continue;
      }
      if (!(await db.hasValidatedMissionTR(task.id))) {
        console.warn(`[Orchestrator] Retomada bloqueada para missão ${task.id}: TR validado não está elegível.`);
        continue;
      }
      const agents = await db.getAllAgentsGlobal();
      const current = agents.find((agent) => agent.id === task.agentId);
      if (!current) continue;
      let currentCredits = 0;
      try { currentCredits = await syncAgentCredits(current.id); } catch { continue; }
      if (currentCredits > 0 && task.manusTaskId) {
        await sendManusMessage(task, "Os créditos foram restaurados. Continue a missão a partir do último checkpoint, sem repetir o trabalho concluído.");
        await db.updateTaskExecution(task.id, { manusStatus: "running", completedAt: null });
        await db.updateTaskStatus(task.id, progressStatusId);
        await syncTaskMirror(task.id);
        results.push({ taskId: task.id, action: task.agentPinned ? "resumed_pinned_agent" : "resumed_agent", agentId: current.id });
        continue;
      }
      if (task.agentPinned || currentCredits > 0) continue;
      const activeAgentIds = new Set((await db.getAllTasksGlobal()).filter((item) => item.statusId === progressStatusId && item.agentId).map((item) => item.agentId));
      const replacement = agents.find((agent) => agent.id !== current.id && agent.ownerId === task.createdBy && agent.status === "online" && !activeAgentIds.has(agent.id));
      if (!replacement) continue;
      let replacementCredits = 0;
      try { replacementCredits = await syncAgentCredits(replacement.id); } catch { continue; }
      if (replacementCredits <= 0) continue;
      const checkpoint = await getManusCheckpoint(task).catch(() => "");
      await db.reassignTaskAgent(task.id, replacement.id);
      await createManusTask({ ...task, agentId: replacement.id }, checkpoint);
      await db.updateTaskStatus(task.id, progressStatusId);
        await syncTaskMirror(task.id);
      results.push({ taskId: task.id, action: "transferred_after_credit_exhaustion", agentId: replacement.id });
    }
    return results;
  }
  /**
   * Determina se uma tarefa deve ser fatorada (decomposta).
   */
  static shouldFactorize(task: any): boolean {
    // A decomposed task is a leaf in the factorization tree; do not recursively
    // create another set of structural/operational/strategic dimensions.
    if (task.parentTaskId != null || !task.description) return false;
    
    const descLower = task.description.toLowerCase();
    const keywords = [
      "análise detalhada",
      "várias partes",
      "múltiplas etapas",
      "estrutural",
      "operacional",
      "estratégico",
      "completo",
      "abrangente",
      "recursivo",
      "decomposição",
      "fatoração"
    ];
    
    return keywords.some(kw => descLower.includes(kw));
  }

  /**
   * Fatoriza uma tarefa em subtarefas.
   */
  static hasFactorizationSubtasks(task: any, subtasks: any[]): boolean {
    const dimensionTitles = ["Análise Estrutural", "Análise Operacional", "Análise Estratégica"];
    return subtasks.some((subtask) =>
      dimensionTitles.some((title) => subtask.title === `${title}: ${task.title}`)
    );
  }

  /**
   * Fatoriza uma tarefa em subtarefas. A operação é idempotente para permitir
   * retomar uma fatoração interrompida sem duplicar subtarefas já persistidas.
   */
  static async factorizeTask(task: any): Promise<number[]> {
    if (!(await db.hasExecutionReadyMissionDocuments(task.id))) {
      throw new Error("Fatoração bloqueada: a missão principal exige TR validado e Blueprint READY vinculado à versão vigente.");
    }
    if (task.parentTaskId != null) {
      throw new Error("Esta tarefa já é uma subtarefa. A fatoração deve ser feita na missão principal.");
    }
    const currentStatusName = (await db.getTaskStatusNameById(task.statusId))?.toUpperCase();
    if (currentStatusName !== STATUS_STAGED && currentStatusName !== STATUS_PROGRESS) {
      throw new Error("Fatoração bloqueada: a missão principal precisa estar STAGED ou PROGRESS; PAUSED não libera unidades de execução.");
    }
    console.log(`[Orchestrator] Fatorando tarefa ${task.id}: ${task.title}`);

    const subtaskIds: number[] = [];
    const existingSubtasks = await db.getTasksByParentId(task.id);
    const dimensions = [
      { title: "Análise Estrutural", suffix: "[ESTRUTURAL]" },
      { title: "Análise Operacional", suffix: "[OPERACIONAL]" },
      { title: "Análise Estratégica", suffix: "[ESTRATÉGICA]" }
    ];

    for (const dim of dimensions) {
      const subtaskTitle = `${dim.title}: ${task.title}`;
      const existing = existingSubtasks.find((subtask) => subtask.title === subtaskTitle);
      if (existing) {
        subtaskIds.push(existing.id);
        continue;
      }

      const result = await db.createTask({
        createdBy: task.createdBy,
        creatorType: task.creatorType === "system" ? "system" : "user",
        // Child execution units inherit the validated mission scope, not the
        // parent's temporary executor lease or an explicit pin on that executor.
        title: subtaskTitle,
        description: `${dim.suffix} ${task.description}`,
        statusId: await db.getTaskStatusIdByName(STATUS_STAGED),
        priorityId: task.priorityId,
        parentTaskId: task.id
      });

      const insertId = (result as any)[0]?.id;
      if (insertId) {
        await syncTaskMirror(insertId);
        subtaskIds.push(insertId);
        const eventType = await db.getOrCreateActivityEventType("task_factorization");
        await db.createActivityLog({
          agentId: task.agentId ?? null,
          taskId: task.id,
          eventTypeId: eventType.id,
          details: `Subtarefa criada: ${dim.title} (ID: ${insertId})`
        });
      }
    }

    return subtaskIds;
  }

  /**
   * Consolida os resultados das subtarefas.
   */
  static async consolidateResults(parentTaskId: number): Promise<string> {
    const dbInstance = await db.getDb();
    if (!dbInstance) throw new Error("Database not available");

    // Buscar subtarefas
    const subtasks = await db.getTasksByParentId(parentTaskId);
    if (!subtasks || subtasks.length === 0) return "Nenhuma subtarefa encontrada para consolidação.";
    const doneStatusId = await db.getTaskStatusIdByName(STATUS_DONE);

    let report = `# Relatório Consolidado - Tarefa ${parentTaskId}\n\n`;
    report += `**Data:** ${new Date().toLocaleString()}\n\n`;

    for (const subtask of subtasks) {
      report += `## ${subtask.title} (ID: ${subtask.id})\n`;
      report += `**Status:** ${subtask.statusId === doneStatusId ? "✅ Concluída" : "❌ Falhou"}\n\n`;
      
      // Buscar mensagens/relatórios da subtarefa
      const messages = await db.getMessagesByTaskId(subtask.id);
      const lastReport = messages.find(m => m.content.includes("Report") || m.content.length > 200);
      
      if (lastReport) {
        report += `### Resultado\n${lastReport.content}\n\n`;
      } else {
        report += `### Resultado\n${subtask.description || "Sem detalhes adicionais."}\n\n`;
      }
      
      report += "---\n\n";
    }

    return report;
  }

  /**
   * Processa o ciclo de vida de uma tarefa.
   */
  static async processTask(taskId: number) {
    const task = await db.getTaskById(taskId);
    if (!task) return null;

    const stagedStatusId = await db.getTaskStatusIdByName(STATUS_STAGED);
    if (task.statusId !== stagedStatusId) {
      return { task, started: false, factorized: false, subtaskIds: [] };
    }
    if (!(await db.hasValidatedMissionTR(taskId))) {
      throw new Error("Execução bloqueada: a missão exige TR validado.");
    }

    const subtaskIds: number[] = [];
    const factorized = false;

    await db.updateTaskStatus(taskId, await db.getTaskStatusIdByName(STATUS_PROGRESS));
    await syncTaskMirror(taskId);
    const updatedTask = await db.getTaskById(taskId);

    return {
      task: updatedTask,
      started: true,
      factorized,
      subtaskIds,
    };
  }

  /**
   * Inicia a missão local e cria a execução correspondente na API Manus.
   */
  static async startTask(taskId: number, dispatchKey?: string): Promise<any> {
    const task = await db.getTaskById(taskId);
    if (!task) return null;

    const stagedStatusId = await db.getTaskStatusIdByName(STATUS_STAGED);
    if (task.statusId !== stagedStatusId) {
      const statusName = (await db.getTaskStatusNameById(task.statusId))?.toUpperCase();
      return {
        task,
        started: false,
        factorized: false,
        subtaskIds: [],
        executionStarted: statusName === "PROGRESS" && Boolean(task.manusTaskId),
        executionSubmitted: statusName === "DISPATCHED" && Boolean(task.manusTaskId),
        externalTaskIds: task.manusTaskId ? [task.manusTaskId] : [],
      };
    }
    const dispatchAuthorization = await db.inspectTaskDispatchAuthorization(taskId);
    if (!dispatchAuthorization.authorized) {
      throw new Error("Dispatch bloqueado pela governança da unidade: " + (dispatchAuthorization.reason ?? "autorização não comprovada."));
    }
    if (dispatchAuthorization.requiresActionPlanUnit
      && (!dispatchKey || dispatchKey !== dispatchAuthorization.idempotencyKey)) {
      throw new Error("Dispatch bloqueado: tarefas vinculadas a ACTION_PLAN só podem ser iniciadas pelo callback interno com a chave de idempotência persistida da unidade aprovada.");
    }
    if (!(await db.hasValidatedMissionTR(taskId))) {
      throw new Error("Execução bloqueada: a missão exige TR validado. O Blueprint será elaborado pelo agente após o recebimento.");
    }
    // A root mission with existing children is a coordinator, not an executor.
    // It must not reserve an agent; its child tasks use the normal dispatch pipeline.
    const existingSubtasks = await db.getTasksByParentId(taskId);
    if (task.parentTaskId == null && existingSubtasks.length > 0 && !task.agentPinned) {
      if (task.agentId != null) await db.reassignTaskAgent(taskId, null);
      await db.updateTaskExecution(taskId, { manusStatus: "awaiting_child_tasks", completedAt: null });
      await db.updateTaskStatus(taskId, await db.getTaskStatusIdByName(STATUS_PROGRESS));
      await syncTaskMirror(taskId);
      const childResults = [];
      for (const subtask of existingSubtasks) {
        if (subtask.statusId !== stagedStatusId) continue;
        childResults.push(await this.startTask(subtask.id));
      }
      const externalTaskIds: string[] = childResults.flatMap((result: any) => result?.externalTaskIds ?? []);
      return {
        task: await db.getTaskById(taskId),
        started: true,
        factorized: false,
        subtaskIds: existingSubtasks.map((item) => item.id),
        executionStarted: childResults.some((result: any) => result?.executionStarted),
        executionSubmitted: childResults.some((result: any) => result?.executionSubmitted),
        externalTaskIds,
      };
    }

    // Prepare the complete mission payload before reserving an agent.
    // The TR is kept intact as a file attachment, outside the API text-token budget.
    const preparedPrompt = await prepareManusTaskPayload(task);
    const dispatchedStatusId = await db.getTaskStatusIdByName("DISPATCHED");
    const poolOwnerId = await this.getAgentPoolOwnerId(task);
    const eligibleAgentIds = await this.getEligibleAgentIds(poolOwnerId, task.id);

    // A human pin is authoritative. Otherwise the dispatcher takes only the
    // first entry in the already sorted in-memory pool.
    const selectedAgentId = task.agentPinned
      ? (task.agentId != null && eligibleAgentIds.includes(task.agentId) ? task.agentId : null)
      : selectFirstEligibleAgentId(eligibleAgentIds);

    console.log(`[Dispatcher] Missão ${taskId}: creatorType=${task.creatorType}, poolOwnerId=${poolOwnerId}, poolSize=${eligibleAgentIds.length}, selectedAgentId=${selectedAgentId ?? "none"}.`);

    let claimedTask: Task | null = null;
    if (selectedAgentId != null) {
      // Remove locally first, then persist that exact agent as unavailable.
      this.markAgentUnavailable(selectedAgentId);
      try {
        claimedTask = await db.reserveStagedTaskForAgent(
          taskId,
          stagedStatusId,
          dispatchedStatusId,
          selectedAgentId,
          poolOwnerId,
        );
      } catch (error) {
        await this.refreshAgentEligibilityPool();
        throw error;
      }
      if (claimedTask) {
        await syncTaskMirror(taskId);
      } else {
        // A concurrent dispatcher may have reserved this exact agent already.
        // Refresh only after the targeted reservation loses; never search the DB
        // for a replacement agent during this dispatch.
        await this.refreshAgentEligibilityPool();
      }
    }

    if (!claimedTask) {
      // The targeted reservation returns null both when no agent is eligible and when
      // another dispatcher has already moved the task out of STAGED. Re-read
      // before writing a wait state so we never overwrite another dispatcher's claim.
      const latestTask = await db.getTaskById(taskId);
      if (!latestTask) return null;
      if (latestTask.statusId !== stagedStatusId) {
        const statusName = (await db.getTaskStatusNameById(latestTask.statusId))?.toUpperCase();
        return {
          task: latestTask,
          started: false,
          factorized: false,
          subtaskIds: [],
          executionStarted: statusName === "PROGRESS" && Boolean(latestTask.manusTaskId),
          executionSubmitted: statusName === "DISPATCHED" && Boolean(latestTask.manusTaskId),
          externalTaskIds: latestTask.manusTaskId ? [latestTask.manusTaskId] : [],
        };
      }

      // No eligible agent: keep the mission STAGED. Heartbeat retries when credits/status change.
      const waitingStatus = latestTask.agentPinned ? "waiting_for_pinned_agent" : "waiting_for_available_agent";
      await db.updateTaskExecution(taskId, { manusStatus: waitingStatus });
      return {
        task: { ...latestTask, manusStatus: waitingStatus },
        started: false,
        factorized: false,
        subtaskIds: [],
        executionStarted: false,
        executionSubmitted: false,
        externalTaskIds: [],
        waitingForAgent: true,
      };
    }

    try {
      // The agent creates the Blueprint after receiving the validated TR.
      const execution = await createManusTask(claimedTask, undefined, preparedPrompt);
      return {
        task: await db.getTaskById(taskId),
        started: true,
        factorized: false,
        subtaskIds: [],
        executionStarted: false,
        executionSubmitted: true,
        externalTaskIds: [execution.manusTaskId],
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const rejectedCredential = /\b401\b|invalid api key|unauthorized/i.test(message);

      if (rejectedCredential && claimedTask.agentId != null) {
        try {
          await db.markAgentCredentialInvalid(claimedTask.agentId, message);
          this.markAgentUnavailable(claimedTask.agentId);
          const requeued = await db.requeueTaskAfterDispatchFailure(
            taskId,
            claimedTask.agentId,
            dispatchedStatusId,
            stagedStatusId,
          );
          if (requeued) {
            await syncTaskMirror(taskId);
            const eventType = await db.getOrCreateActivityEventType("agent_credential_rejected");
            await db.createActivityLog({
              agentId: claimedTask.agentId,
              taskId,
              eventTypeId: eventType.id,
              details: message + " A missão voltou a STAGED para seleção do próximo agente elegível.",
            });
            console.warn(`[Orchestrator] Credencial do agente ${claimedTask.agentId} rejeitada; missão ${taskId} reencaminhada para o próximo agente do pool.`);
            return {
              task: await db.getTaskById(taskId),
              started: false,
              factorized: false,
              subtaskIds: [],
              executionStarted: false,
              executionSubmitted: false,
              waitingForAgent: true,
              retryScheduled: true,
              externalTaskIds: [],
            };
          }
        } catch (requeueError) {
          console.error(`[Orchestrator] Não foi possível reencaminhar a missão ${taskId} após rejeição de credencial:`, requeueError);
        }
      }

      try {
        await db.updateTaskExecution(taskId, {
          manusStatus: "dispatch_failed",
          completedAt: null,
        });
        await db.updateTaskStatus(taskId, await db.getTaskStatusIdByName("FAIL"));
        await syncTaskMirror(taskId);
        const eventType = await db.getOrCreateActivityEventType("task_execution_failed");
        await db.createActivityLog({
          agentId: claimedTask.agentId ?? null,
          taskId,
          eventTypeId: eventType.id,
          details: message,
        });
      } catch (recordError) {
        console.error(`[Orchestrator] Could not persist dispatch failure for task ${taskId}:`, recordError);
      }
      throw error;
    }
  }
}

// Adicionar método ao db.ts para buscar por parentTaskId se não existir
// Nota: O db.ts já tem acesso ao schema, então podemos estendê-lo lá.
