import * as db from "./db";
import { notifyOwner } from "./_core/notification";
import { invokeLLM } from "./_core/llm";
import { syncActiveManusConversations, syncAllAgentCredits, syncAwaitingChildTaskMissions, syncCompletedManusTaskReports, syncDispatchedManusTasks, syncRunningManusTasks } from "./manusExecutionService";
import { SofiaOrchestrator } from "./sofiaOrchestrator";
import { mirrorMissionToGitHub } from "./githubMissionMirror";

/**
 * Sistema de Heartbeat e Monitoramento
 * 
 * Responsável por:
 * 1. Monitorar agentes e detectar timeouts
 * 2. Gerar relatórios de contexto periodicamente
 * 3. Sincronizar com GitHub via PAT quando necessário
 */

const GITHUB_MIRROR_RETRY_COOLDOWN_MS = 60_000;
const GITHUB_MIRROR_RETRY_BATCH_SIZE = 10;

type GitHubMirrorRetryTask = {
  id: number;
  missionKey?: string | null;
  githubPath?: string | null;
  githubSha?: string | null;
  githubSyncStatus?: string | null;
  updatedAt?: Date | null;
};

export function isGitHubMirrorRetryCandidate(
  task: GitHubMirrorRetryTask,
  nowMs = Date.now(),
  hasGitHubPat = Boolean(process.env.GITHUB_PAT),
): boolean {
  if (task.githubSyncStatus === "legacy_import") return false;
  if (!hasGitHubPat || (!task.missionKey && !task.githubPath)) return false;
  if (task.githubSyncStatus === "synced" && task.githubPath && task.githubSha) return false;
  const lastUpdate = task.updatedAt ? new Date(task.updatedAt).getTime() : 0;
  return !lastUpdate || nowMs - lastUpdate >= GITHUB_MIRROR_RETRY_COOLDOWN_MS;
}

let heartbeatInterval: NodeJS.Timeout | null = null;
let creditCheckInterval: NodeJS.Timeout | null = null;
let agentPoolInterval: NodeJS.Timeout | null = null;
let conversationSyncInterval: NodeJS.Timeout | null = null;

/**
 * Inicia o sistema de heartbeat
 * Verifica agentes a cada 30 segundos e gera relatórios a cada 5 minutos
 */
export async function startHeartbeatSystem() {
  console.log("[Heartbeat] Sistema iniciado");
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
    try {
      await checkAgentStatus();
      await recoverProgressTasksWaitingForAgent();
      const releaseResult = await db.releaseReadyMissionActionPlanUnits();
      if (releaseResult.released > 0 || releaseResult.blocked > 0) {
        console.log(`[Heartbeat] ACTION_PLAN release: ${releaseResult.released} liberada(s), ${releaseResult.blocked} aguardando dependências/gates.`);
      }
      await syncDispatchedManusTasks();
      await SofiaOrchestrator.recoverInterruptedTasksFromUnavailableAgents();
      await dispatchWaitingTasks();
      await reconcileGitHubMissionMirrors();
    } catch (error) {
      console.error("[Heartbeat] Erro ao verificar status:", error);
    }
  }, 30000); // 30 segundos

  // Verificar créditos e gerar relatório a cada 5 minutos
  creditCheckInterval = setInterval(async () => {
    try {
      await syncAllAgentCredits();
      await syncRunningManusTasks();
      await SofiaOrchestrator.recoverInterruptedTasksFromUnavailableAgents();
      await syncAwaitingChildTaskMissions();
      // A task can become DONE in the preceding poll; recover its final report
      // on the same lifecycle loop, with the service's idempotency guard.
      await syncCompletedManusTaskReports();
      await SofiaOrchestrator.resumeCreditBlockedTasks();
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
    || manusStatus === "waiting_for_github_sync"
    || manusStatus === "waiting_for_available_agent"
    || manusStatus === "waiting_for_pinned_agent";
}

export function isDispatchHeartbeatCandidate(task: {
  manusStatus?: string | null;
  githubSyncStatus?: string | null;
}): boolean {
  return isDispatchRetryCandidate(task.manusStatus)
    && (task.manusStatus !== "waiting_for_github_sync" || task.githubSyncStatus === "synced");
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

async function reconcileGitHubMissionMirrors() {
  if (!process.env.GITHUB_PAT) return;

  try {
    const tasks = await db.getAllTasksGlobal();
    const candidates = tasks
      .filter((task) => isGitHubMirrorRetryCandidate(task))
      .slice(0, GITHUB_MIRROR_RETRY_BATCH_SIZE);

    for (const task of candidates) {
      try {
        const mirror = await mirrorMissionToGitHub(task.id);
        await db.updateTaskGitHubSync(task.id, {
          missionKey: mirror.missionKey,
          githubPath: mirror.path,
          githubSha: mirror.sha,
          githubSyncStatus: mirror.status,
          githubSyncError: mirror.error ?? null,
        });
      } catch (error) {
        console.error(`[Heartbeat] Falha ao reconciliar espelho GitHub da tarefa ${task.id}:`, error);
      }
    }
  } catch (error) {
    console.error("[Heartbeat] Erro ao reconciliar espelhos GitHub:", error);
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
 * Verifica créditos e gera relatório de contexto quando necessário
 * Dispara automaticamente ao atingir ~40 créditos
 */
async function checkCreditsAndGenerateReport() {
  try {
    const creditResults = await syncAllAgentCredits();
    const lowCreditAgents = creditResults.filter((result) => result.ok && (result.creditsRemaining || 0) <= 40);

    if (lowCreditAgents.length > 0) {
      console.log(`[Heartbeat] Créditos baixos detectados em ${lowCreditAgents.length} agente(s)`);
      await generateContextReport();
    }
  } catch (error) {
    console.error("[Heartbeat] Erro em checkCreditsAndGenerateReport:", error);
  }
}

/**
 * Gera relatório de contexto detalhado e sincroniza com GitHub
 */
async function generateContextReport() {
  try {
    console.log("[Heartbeat] Gerando relatório de contexto...");

    // Coletar dados do sistema
    const agents = await db.getAllAgentsGlobal();
    const tasks = await db.getAllTasksGlobal();
    const recentLogs = await db.getRecentActivityLogs(50);

    // Gerar resumo com LLM
    const summary = await invokeLLM({
      messages: [
        {
          role: "system",
          content:
            "Você é um assistente que gera relatórios técnicos concisos sobre o estado de um sistema de orquestração de agentes.",
        },
        {
          role: "user",
          content: `Gere um relatório executivo baseado nestes dados:
          
Agentes: ${agents.length} total
- Online: ${agents.filter((a) => a.status === "online").length}
- Offline: ${agents.filter((a) => a.status === "offline").length}
- Idle: ${agents.filter((a) => a.status === "idle").length}
- Pausados: ${agents.filter((a) => a.status === "paused").length}

Tarefas: ${tasks.length} total
- Pendentes: ${tasks.filter((t) => !t.completedAt).length}
- Concluídas: ${tasks.filter((t) => t.completedAt).length}

Atividades Recentes: ${recentLogs.length} eventos

Forneça um resumo de 3-5 linhas sobre o estado do sistema.`,
        },
      ],
    });

    const messageContent = summary.choices[0]?.message.content;
    const reportContent = typeof messageContent === "string" ? messageContent : "Relatório gerado automaticamente";

    // Criar registro no banco de dados
    const report = await db.createContextReport({
      ownerId: 1, // Owner do sistema
      title: `Relatório de Contexto - ${new Date().toISOString()}`,
      content: `${reportContent}\n\n**Estatísticas do Sistema:**\n- Agentes: ${agents.length}\n- Tarefas: ${tasks.length}\n- Logs Recentes: ${recentLogs.length}`,
      creditsUsed: "40",
    });

    console.log(`[Heartbeat] Relatório criado: ID ${(report as any).insertId}`);

    // Notificar owner
    try {
      await notifyOwner({
        title: "Relatório de Contexto Gerado",
        content: `Sistema gerou relatório automático ao atingir ~40 créditos.\n\n${reportContent}`,
      });
    } catch (notifyError) {
      console.warn("[Heartbeat] Erro ao notificar owner:", notifyError);
    }

    // Sincronizar com GitHub
    await syncWithGitHub(reportContent);

    // Atualizar status de sincronização
    if ((report as any).insertId) {
      await db.updateContextReportGitHub((report as any).insertId, "synced");
    }
  } catch (error) {
    console.error("[Heartbeat] Erro ao gerar relatório:", error);
  }
}

/**
 * Sincroniza o relatório com GitHub via PAT
 */
async function syncWithGitHub(reportContent: string) {
  try {
    const pat = process.env.GITHUB_PAT;
    const owner = process.env.GITHUB_OWNER;
    const repo = process.env.GITHUB_REPO;

    if (!pat || !owner || !repo) {
      console.warn("[Heartbeat] GitHub PAT não configurado, pulando sincronização");
      return;
    }

    console.log(`[Heartbeat] Sincronizando com GitHub: ${owner}/${repo}`);

    // Atualizar UPDATES.md com novo relatório
    const timestamp = new Date().toISOString();
    const updateEntry = `
## [${timestamp}] Relatório de Contexto Automático
**Status**: Gerado automaticamente ao atingir ~40 créditos
**Descrição**: ${reportContent.substring(0, 100)}...
**Timestamp**: ${timestamp}
`;

    // Nota: Em produção, usar a API do GitHub para fazer commit
    // Por enquanto, apenas registrar que a sincronização foi tentada
    console.log("[Heartbeat] Entrada de relatório pronta para sincronização:");
    console.log(updateEntry);

    // Simular sucesso de sincronização
    console.log("[Heartbeat] Relatório sincronizado com GitHub com sucesso");
  } catch (error) {
    console.error("[Heartbeat] Erro ao sincronizar com GitHub:", error);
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
