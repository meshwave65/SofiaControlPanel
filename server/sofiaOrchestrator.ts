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

// A single durable queue is rebuilt by the heartbeat every 60 seconds.
// Dispatch reads only its first row; no agent scan or sort occurs per mission.
let agentPoolRefreshPromise: Promise<void> | null = null;
let agentPoolReady = false;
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
      const [agents, progressStatusId, dispatchedStatusId, stagedStatusId] = await Promise.all([
        db.getAllAgentsGlobal(),
        db.getTaskStatusIdByName(STATUS_PROGRESS),
        db.getTaskStatusIdByName("DISPATCHED"),
        db.getTaskStatusIdByName(STATUS_STAGED),
      ]);
      const taskReservations = await db.getAgentPoolTaskReservations([
        progressStatusId,
        dispatchedStatusId,
        stagedStatusId,
      ]);

      // Check credential decryption only for agents that pass the inexpensive
      // status/connection/credit checks. This work happens in the 60s refresh,
      // never in the mission dispatch path.
      const preliminarilyEligible = (agents as any[]).filter((agent) => {
        const credits = agent.creditsRemaining == null ? null : Number(agent.creditsRemaining);
        return agent.status === "online"
          && agent.connectionStatus === "connected"
          && Boolean(agent.manusToken)
          && agent.dispatchBusy !== true
          && credits !== null && Number.isFinite(credits) && credits > 0;
      });
      const credentialReadyAgentIds = new Set<number>();
      await Promise.all(preliminarilyEligible.map(async (agent) => {
        try {
          const credentials = await db.getManusCredentialsForAgent(Number(agent.id));
          if (credentials?.manusToken) credentialReadyAgentIds.add(Number(agent.id));
        } catch {
          console.warn(
            `[AgentPool] Agente ${agent.id} excluído: credencial Manus não pôde ser descriptografada.`,
          );
        }
      }));

      // The agent-owned busy signal is authoritative after acceptance.
      // A task merely marked PROGRESS while waiting for an executor is not busy.
      const busyAgentIds = new Set<number>([
        ...(agents as any[])
          .filter((agent) => agent.dispatchBusy === true)
          .map((agent) => Number(agent.id)),
        ...taskReservations
          .filter((task: any) => task.statusId === progressStatusId && task.manusStatus === "running")
          .map((task: any) => Number(task.agentId)),
      ]);
      // A submitted DISPATCHED task reserves its executor until task.detail
      // confirms running or the monitor recovers the unaccepted dispatch.
      const pendingDispatchAgentIds = new Set<number>(taskReservations
        .filter((task: any) => task.statusId === dispatchedStatusId)
        .map((task: any) => Number(task.agentId)));
      const reservedTasks = taskReservations.filter((task: any) =>
        task.statusId === stagedStatusId && task.agentId != null && task.agentPinned
      );

      const platformOwnerOpenId = ENV.ownerOpenId || process.env.OWNER_OPEN_ID;
      const platformOwner = platformOwnerOpenId ? await db.getUserByOpenId(platformOwnerOpenId) : null;
      systemPoolOwnerIdCache = platformOwner?.id ?? null;

      const byOwner = new Map<number, any[]>();
      for (const agent of agents as any[]) {
        const ownerId = Number(agent.ownerId);
        const ownerAgents = byOwner.get(ownerId) ?? [];
        ownerAgents.push(agent);
        byOwner.set(ownerId, ownerAgents);
      }

      const refreshedAt = new Date();
      const entries: Array<{
        ownerId: number;
        agentId: number;
        rank: number;
        creditsRemaining: string;
        reservedTaskId: number | null;
        refreshedAt: Date;
      }> = [];

      for (const [ownerId, ownerAgents] of Array.from(byOwner.entries())) {
        const byId = new Map<number, any>(ownerAgents.map((agent: any) => [Number(agent.id), agent]));
        const reservedAgentIds = new Set<number>();

        // Preserve explicit task reservations as task-scoped queue rows. A
        // pinned agent is never exposed to another mission's general queue.
        for (const task of reservedTasks) {
          const taskPoolOwnerId = task.creatorType === "system"
            ? (task.ownerUserId ?? systemPoolOwnerIdCache)
            : (task.ownerUserId ?? task.createdBy);
          if (taskPoolOwnerId == null || Number(taskPoolOwnerId) !== ownerId) continue;
          const id = Number(task.agentId);
          const agent = byId.get(id);
          const credits = agent?.creditsRemaining == null ? null : Number(agent.creditsRemaining);
          const canHonor = Boolean(agent)
            && agent.status === "online"
            && agent.connectionStatus === "connected"
            && Boolean(agent.manusToken)
            && credentialReadyAgentIds.has(id)
            && credits !== null && Number.isFinite(credits) && credits > 0
            && !busyAgentIds.has(id)
            && !pendingDispatchAgentIds.has(id)
            && !reservedAgentIds.has(id);
          if (!canHonor) continue;
          entries.push({
            ownerId,
            agentId: id,
            rank: 0,
            creditsRemaining: String(credits),
            reservedTaskId: Number(task.id),
            refreshedAt,
          });
          reservedAgentIds.add(id);
        }

        const eligible = ownerAgents.filter((agent: any) => {
          const id = Number(agent.id);
          const credits = agent.creditsRemaining == null ? null : Number(agent.creditsRemaining);
          return agent.status === "online"
            && agent.connectionStatus === "connected"
            && Boolean(agent.manusToken)
            && credentialReadyAgentIds.has(id)
            && credits !== null && Number.isFinite(credits) && credits > 0
            && !busyAgentIds.has(id)
            && !pendingDispatchAgentIds.has(id)
            && !reservedAgentIds.has(id);
        });
        eligible.sort((left: any, right: any) => {
          const delta = Number(right.creditsRemaining) - Number(left.creditsRemaining);
          if (delta !== 0) return delta;
          const leftUpdated = left.creditsUpdatedAt ? new Date(left.creditsUpdatedAt).getTime() : Number.NEGATIVE_INFINITY;
          const rightUpdated = right.creditsUpdatedAt ? new Date(right.creditsUpdatedAt).getTime() : Number.NEGATIVE_INFINITY;
          return leftUpdated - rightUpdated || Number(left.id) - Number(right.id);
        });

        eligible.forEach((agent: any, index: number) => {
          entries.push({
            ownerId,
            agentId: Number(agent.id),
            rank: index + 1,
            creditsRemaining: String(agent.creditsRemaining),
            reservedTaskId: null,
            refreshedAt,
          });
        });
      }

      await db.replaceAgentEligibilityPool(entries, {
        progress: progressStatusId,
        dispatched: dispatchedStatusId,
        staged: stagedStatusId,
      });
      agentPoolReady = true;
      const eligibleCount = entries.filter((entry) => entry.reservedTaskId === null).length;
      console.log(`[AgentPool] Fila persistida atualizada: ${agents.length} agentes; ${eligibleCount} elegíveis; ${entries.length - eligibleCount} reservas por tarefa.`);
    })().finally(() => { agentPoolRefreshPromise = null; });
    return agentPoolRefreshPromise;
  }

  /** Reads exactly one row from the persisted queue; never materializes the list. */
  static async getFirstEligibleAgentId(ownerId: number, reservedTaskId?: number) {
    if (!agentPoolReady) await this.refreshAgentEligibilityPool();
    return db.getFirstEligibleAgentFromPool(ownerId, reservedTaskId);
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

  static async markAgentUnavailable(agentId: number | null | undefined) {
    if (agentId == null) return;
    await db.removeAgentFromEligibilityPool(Number(agentId));
  }
  /**
   * Reassigns only confirmed interrupted executions whose previous agent is
   * offline/paused. The old Manus conversation is captured before clearing its
   * task ID, then the normal dispatcher selects the first row of the pool.
   */
  static async recoverInterruptedTasksFromUnavailableAgents() {
    const candidates = await db.getInterruptedTasksForRecovery();
    const stagedStatusId = await db.getTaskStatusIdByName(STATUS_STAGED);
    const results: Array<{
      taskId: number;
      previousAgentId: number;
      waitingForAgent: boolean;
      executionSubmitted: boolean;
    }> = [];

    for (const candidate of candidates) {
      try {
        if (candidate.agentPinned || candidate.agentId == null || !candidate.manusTaskId) continue;
        if ((await db.getTasksByParentId(candidate.id)).length > 0) continue;

        const authorization = await db.inspectTaskDispatchAuthorization(candidate.id);
        if (!authorization.authorized) {
          console.warn(`[Orchestrator] Recuperação da tarefa ${candidate.id} bloqueada pela governança: ${authorization.reason ?? "sem autorização vigente"}.`);
          continue;
        }
        if (!(await db.hasValidatedMissionTR(candidate.id))) {
          console.warn(`[Orchestrator] Recuperação da tarefa ${candidate.id} bloqueada: TR validado não encontrado.`);
          continue;
        }

        const task = await db.getTaskById(candidate.id);
        if (!task || task.agentPinned || task.agentId == null || !task.manusTaskId) continue;

        let checkpoint = "";
        try {
          checkpoint = await getManusCheckpoint(task);
        } catch (error) {
          console.warn(`[Orchestrator] Não foi possível recuperar checkpoint Manus da tarefa ${task.id}; tentando mensagens persistidas.`, error);
        }
        if (!checkpoint.trim()) {
          const persistedMessages = await db.getMessagesByTaskId(task.id);
          checkpoint = persistedMessages
            .filter((message: any) => message.isAssistant && typeof message.content === "string" && message.content.trim())
            .map((message: any) => message.content)
            .join("\n\n")
            .slice(0, 18000);
        }
        if (!checkpoint.trim()) {
          console.warn(`[Orchestrator] Tarefa ${task.id} mantida PAUSED: não há checkpoint recuperável para evitar repetição de trabalho.`);
          continue;
        }

        const previousAgentId = Number(task.agentId);
        const recoveryClaim = await db.claimInterruptedTaskForRecovery(
          task.id,
          previousAgentId,
          stagedStatusId,
          checkpoint,
        );
        if (!recoveryClaim) continue;

        const previousManusTaskId = recoveryClaim.previousManusTaskId;
        const eventType = await db.getOrCreateActivityEventType("agent_unavailable_task_reassigned");
        await db.createActivityLog({
          agentId: previousAgentId,
          taskId: task.id,
          eventTypeId: eventType.id,
          details: `Execução interrompida confirmada; agente indisponível. Manus anterior=${previousManusTaskId}. Checkpoint preservado (${checkpoint.length} caracteres); missão devolvida ao despachante para seleção do primeiro agente elegível.`,
        });

        const dispatchResult = await this.startTask(
          task.id,
          authorization.idempotencyKey ?? undefined,
        );
        results.push({
          taskId: task.id,
          previousAgentId,
          waitingForAgent: Boolean(dispatchResult?.waitingForAgent),
          executionSubmitted: Boolean(dispatchResult?.executionSubmitted),
        });
      } catch (error) {
        console.error(`[Orchestrator] Falha ao recuperar execução interrompida da tarefa ${candidate.id}:`, error);
      }
    }
    return results;
  }

  static async resumeCreditBlockedTasks() {
    const waiting = (await db.getAllTasksGlobal()).filter((task) => task.manusStatus === "waiting_credit" && task.agentId);
    const dispatchedStatusId = await db.getTaskStatusIdByName("DISPATCHED");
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
      if (task.agentId == null) continue;
      const current = await db.getAgentById(task.agentId);
      if (!current) continue;
      let currentCredits = 0;
      try { currentCredits = await syncAgentCredits(current.id); } catch { continue; }
      if (currentCredits > 0 && task.manusTaskId) {
        await sendManusMessage(task, "Os créditos foram restaurados. Continue a missão a partir do último checkpoint, sem repetir o trabalho concluído.");
        await db.updateTaskExecution(task.id, { manusStatus: "manual_resume_pending", completedAt: null });
        await syncTaskMirror(task.id);
        results.push({ taskId: task.id, action: task.agentPinned ? "resume_requested_waiting_acceptance" : "resume_requested_waiting_acceptance", agentId: current.id });
        continue;
      }
      if (task.agentPinned || currentCredits > 0) continue;

      // Replacement follows the same precomputed queue as every other dispatch:
      // remove the exhausted executor, then consume only rank 1.
      const poolOwnerId = await this.getAgentPoolOwnerId(task);
      await this.markAgentUnavailable(current.id);
      const replacementAgentId = await this.getFirstEligibleAgentId(poolOwnerId);
      if (!replacementAgentId || replacementAgentId === current.id) continue;
      const replacementConsumed = await db.consumeAgentFromEligibilityPool(poolOwnerId, replacementAgentId);
      if (!replacementConsumed) continue;

      const checkpoint = await getManusCheckpoint(task).catch(() => "");
      await db.updateTaskExecution(task.id, { continuationContext: checkpoint });
      await db.reassignTaskAgent(task.id, replacementAgentId);
      await createManusTask({ ...task, agentId: replacementAgentId }, checkpoint);
      await db.updateTaskStatus(task.id, dispatchedStatusId);
      await syncTaskMirror(task.id);
      results.push({ taskId: task.id, action: "transferred_after_credit_exhaustion", agentId: replacementAgentId });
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
   * Compatibilidade para chamadas legadas: toda inicialização usa o mesmo
   * pipeline de despacho, reserva e confirmação do executor.
   */
  static async processTask(taskId: number) {
    return this.startTask(taskId);
  }

  /**
   * Inicia a missão local e cria a execução correspondente na API Manus.
   */
  static async startTask(taskId: number, dispatchKey?: string, continuationContext?: string): Promise<any> {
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
    const effectiveContinuationContext = continuationContext ?? task.continuationContext ?? undefined;
    const preparedPrompt = await prepareManusTaskPayload(task, effectiveContinuationContext);
    const dispatchedStatusId = await db.getTaskStatusIdByName("DISPATCHED");
    const poolOwnerId = await this.getAgentPoolOwnerId(task);
    // A pinned task reads only its reserved row; every other task reads
    // only the first row (rank 1) from the durable credit-ordered queue.
    const selectedAgentId = await this.getFirstEligibleAgentId(
      poolOwnerId,
      task.agentPinned ? task.id : undefined,
    );

    console.log(`[Dispatcher] Missão ${taskId}: creatorType=${task.creatorType}, poolOwnerId=${poolOwnerId}, selectedAgentId=${selectedAgentId ?? "none"}.`);

    let claimedTask: Task | null = null;
    if (selectedAgentId != null) {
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
      const execution = await createManusTask(claimedTask, effectiveContinuationContext, preparedPrompt);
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
          await this.markAgentUnavailable(claimedTask.agentId);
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
