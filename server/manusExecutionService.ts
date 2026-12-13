import { createHash } from "node:crypto";
import * as db from "./db";
import { buildTaskArtifactStorageReference, uploadTaskArtifact } from "./controlPanelStorage";
import { validateMissionBlueprintContent } from "./missionBlueprint";
import { mirrorMissionToGitHub, mirrorTaskArtifactToGitHub } from "./githubMissionMirror";
import { validateAndPersistMissionActionPlan } from "./actionPlanService";

const MANUS_API_BASE = "https://api.manus.ai/v2";
const REQUEST_TIMEOUT_MS = 30_000;

type ManusTaskResponse = {
  ok?: boolean;
  request_id?: string;
  task_id?: string;
  status?: "delivered" | "pending_owner_review";
  task?: {
    id?: string;
    status?: string;
    credit_usage?: number;
    has_running_background_jobs?: boolean;
  };
  error?: { code?: string; message?: string };
};
type ManusFileResponse = ManusTaskResponse & {
  file?: {
    id?: string;
    filename?: string;
    status?: "pending" | "uploaded" | "deleted" | "error";
    error_message?: string | null;
  };
  upload_url?: string;
};
type ManusPromptAttachment = {
  filename: string;
  content: string;
  contentType: string;
};
type PreparedManusTaskPayload = {
  text: string;
  attachments: ManusPromptAttachment[];
};

type LocalTask = Awaited<ReturnType<typeof db.getTaskById>>;
export type ManusAttachment = {
  type?: string;
  filename?: string;
  url?: string;
  path?: string;
  content_type?: string;
  file_uid?: string;
  version_uid?: string;
};
export type ManusMessageEvent = {
  id?: string;
  type?: string;
  timestamp?: number;
  created_at?: string;
  user_message?: { content?: string; attachments?: ManusAttachment[] };
  assistant_message?: {
    content?: string | Array<{ type?: string; text?: string }>;
    attachments?: ManusAttachment[];
  };
  error_message?: { content?: string; error_type?: string };
  status_update?: { agent_status?: string; brief?: string; description?: string };
  tool_used?: { tool?: string; brief?: string; description?: string };
  plan_update?: { steps?: Array<{ status?: string; title?: string }> };
  new_plan_step?: { title?: string };
  structured_output_result?: { success?: boolean; error?: string | null };
  addon_interaction?: { title?: string; sensitive?: boolean; info?: { message?: string } };
};
type ManusMessagesResponse = ManusTaskResponse & {
  messages?: ManusMessageEvent[];
  has_more?: boolean;
  next_cursor?: string;
};

function apiError(response: Response, payload: ManusTaskResponse) {
  const message = payload.error?.message || `Manus API retornou HTTP ${response.status}`;
  return new Error(message);
}

async function manusRequest<T extends ManusTaskResponse>(token: string, path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${MANUS_API_BASE}${path}`, {
    ...init,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    headers: {
      "x-manus-api-key": token,
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
  });

  const payload = await response.json().catch(() => ({})) as T;
  if (!response.ok || payload.ok === false) throw apiError(response, payload);
  return payload;
}

// Manus limits combined message text to approximately 5,000 estimated tokens.
// Keep a small safety margin for the operational instructions; mission documents
// are attached as files and therefore do not consume this text budget.
const MAX_MANUS_ESTIMATED_TOKENS = 4600;
const MANUS_CHARS_PER_ESTIMATED_TOKEN = 2.5;

export function estimateManusPromptTokens(prompt: string): number {
  // Conservative local estimate: Portuguese prose, JSON and punctuation tend to
  // tokenize more densely than plain English. Keep about 8% headroom below Manus' 5k cap.
  return Math.ceil(prompt.length / MANUS_CHARS_PER_ESTIMATED_TOKEN);
}

export async function prepareManusTaskPayload(
  task: NonNullable<LocalTask>,
  continuationContext?: string,
): Promise<PreparedManusTaskPayload> {
  const missionRootId = await db.getMissionRootTaskId(task.id);
  const missionDocs = missionRootId == null
    ? []
    : await db.getMissionDocumentsForTask(missionRootId, task.createdBy, false);
  // A legacy SOFIA-authored draft FR was generated automatically during system
  // mission creation. It is historical data, not an executor artifact, and must
  // not turn a new mission into a continuation. Agent-authored FRs remain valid.
  const operationalMissionDocs = missionDocs.filter((document: any) => !(
    document.typeKey === "FR"
    && document.documentKey === "FR"
    && document.latestVersion?.authorType === "SOFIA"
    && String(document.latestVersion?.state ?? "").toUpperCase() === "DRAFT"
  ));

  const operationalDocumentTypes = new Set(["BLUEPRINT", "FR", "FOR", "CHECKPOINT", "HANDOFF", "OR", "ACTION_PLAN"]);
  const missionContext = await Promise.all(operationalMissionDocs.map(async (document: any) => {
    const latest = document.latestVersion;
    if (!latest) {
      return {
        type: document.typeKey,
        key: document.documentKey,
        version: null,
        versionId: null,
        state: null,
        sourceDocumentVersionId: null,
        content: null,
      };
    }

    // ORIGINAL_REQUEST is intentionally not copied into the prompt: its scope is
    // already represented by the approved TR, avoiding the duplication that caused
    // the 5,000-token rejection. Keep the document metadata for traceability.
    const includeContent = document.typeKey === "TR" || operationalDocumentTypes.has(document.typeKey);
    const stored = includeContent
      ? await db.getMissionDocumentVersionForTask(
        missionRootId!,
        document.id,
        latest.version,
        task.createdBy,
        false,
      )
      : null;

    return {
      type: document.typeKey,
      key: document.documentKey,
      version: latest.version,
      versionId: latest.id,
      state: latest.state,
      sourceDocumentVersionId: latest.sourceDocumentVersionId ?? null,
      content: stored?.version?.content ?? null,
    };
  }));

  const currentTR = missionContext.find((document: any) => document.type === "TR" && document.key === "TR");
  if (!currentTR?.content) {
    throw new Error("O TR validado da missão não foi recuperado integralmente. O dispatch foi interrompido para não iniciar a execução sem o escopo aprovado.");
  }
  const currentBP = missionContext.find((document: any) => document.type === "BLUEPRINT" && document.key === "BLUEPRINT");
  const currentFR = missionContext.find((document: any) => document.type === "FR" && document.key === "FR");
  const currentFOR = missionContext.find((document: any) => document.type === "FOR" && document.key === "FOR");
  const currentActionPlan = missionContext.find((document: any) => document.type === "ACTION_PLAN" && document.key === "ACTION_PLAN");
  const existingOperationalArtifactTypes = missionContext
    .filter((document: any) => operationalDocumentTypes.has(document.type))
    .map((document: any): string => String(document.type))
    .filter((type, index, types) => types.indexOf(type) === index)
    .sort();
  const checkpointPresent = missionContext.some((document: any) => document.type === "CHECKPOINT");
  const handoffCount = missionContext.filter((document: any) => document.type === "HANDOFF").length;
  const existingORCount = missionContext.filter((document: any) => document.type === "OR").length;
  const missionInventoryCheck = {
    missionKind: existingOperationalArtifactTypes.length === 0 ? "NOVA MISSÃO" : "CONTINUIDADE",
    trValidated: Boolean(currentTR && ["VALIDATED", "ACTIVE", "REORIENTED"].includes(currentTR.state)),
    existingOperationalArtifactTypes,
    checkpointPresent,
    handoffCount,
    bpPresent: Boolean(currentBP),
    bpLinkedToCurrentTR: currentBP ? currentBP.sourceDocumentVersionId === currentTR?.versionId : false,
    frPresent: Boolean(currentFR),
    frLinkedToCurrentTR: currentFR ? currentFR.sourceDocumentVersionId === currentTR?.versionId : false,
    forPresent: Boolean(currentFOR),
    actionPlanPresent: Boolean(currentActionPlan),
    actionPlanApproved: currentActionPlan?.state === "APPROVED",
    actionPlanLinkedToCurrentBlueprint: Boolean(
      currentActionPlan && currentBP && currentActionPlan.sourceDocumentVersionId === currentBP.versionId,
    ),
    existingORCount,
    initialProtocolMissing: [
      !checkpointPresent ? "CHECKPOINT" : null,
      handoffCount === 0 ? "HANDOFF" : null,
      !currentBP ? "BLUEPRINT" : currentBP.sourceDocumentVersionId !== currentTR?.versionId ? "BLUEPRINT_REVIEW" : null,
      !currentFR ? "FR" : currentFR.sourceDocumentVersionId !== currentTR?.versionId ? "FR_REVIEW" : null,
      !currentFOR ? "FOR" : null,
      !currentActionPlan || currentActionPlan.state !== "APPROVED"
        || !currentBP || currentActionPlan.sourceDocumentVersionId !== currentBP.versionId ? "ACTION_PLAN" : null,
    ].filter(Boolean),
  };

  const workflowInstructions = [
    "TR VALIDADO autoriza o despacho; não solicite nova aprovação.",
    "Confira inventário e proveniência: sem artefatos operacionais = NOVA MISSÃO; caso contrário = CONTINUIDADE. Não invente dados.",
    "NOVA MISSÃO: persista, nesta ordem, CHECKPOINT, HANDOFF-INITIAL, BP READY vinculado ao TR, ACTION_PLAN, FR DRAFT vinculado ao TR e FOR DRAFT.",
    "Depois de persistir o BP READY, produza o ACTION_PLAN em JSON conforme o schema: schemaVersion=1, objective, expectedOutcome, tasks, globalRisks, reversibility, approvalRequired=false e approvalReason. Cada task deve conter id T01/T02..., title, description, dependsOn, proposedAgentId=null, agentRationale, estimatedCredits=null, creditEstimateBasis, acceptanceCriteria, risks e reversibility. Respeite o TR e o BP; não peça aprovação do plano inteiro. Envie-o como documento type=ACTION_PLAN e documentKey=ACTION_PLAN no mesmo SOFIA_MISSION_UPDATE. O SCP valida, registra como APPROVED e materializa as unidades.",
    "O BP deve conter, nesta ordem: Objetivo operacional; Escopo executável; Exclusões e premissas; Etapas e unidades de trabalho; Dependências e paralelismo; Perfil/capacidade do executor; Entradas e contexto autorizado; Restrições e riscos; Critérios objetivos de aceite; Evidências exigidas; Validação e consolidação; Contingência; Bloqueios e gates pendentes.",
    "CONTINUIDADE: reconcilie artefatos/versões, preserve histórico e corrija só ausências/vínculos. Não altere TR ou BP durante a execução; se ACTION_PLAN estiver ausente ou incompatível com o BP vigente, produza-o e envie-o ao SCP.",
    "Execute etapas do BP sequencialmente; antes/depois confira e persista OR-<stepId>, FR, FOR, CHECKPOINT e HANDOFF. Não aguarde aprovação.",
    "ACTION_PLAN: decomponha o trabalho do BP em unidades executáveis pequenas, IDs T01/T02..., dependências explícitas e critérios objetivos. Não fixe agentes (proposedAgentId=null), não estime créditos (estimatedCredits=null), approvalRequired=false. FR: objetivo, desenvolvimento, resultados e conclusão. FOR: ORs, problemas, soluções e aprendizados.",
    "Somente quando o TR/Blueprint exigir ou justificar uma unidade executável independente, delegue-a a uma missão filha. NÃO crie subtarefa/child task nativa na Manus e não declare que criou uma filha apenas em texto. Solicite a criação pelo SCP preenchendo child_missions no bloco SOFIA_MISSION_UPDATE.",
    "Cada child_missions deve conter objetos com key estável e única (ex.: C01), title, description objetiva e missionClass. O SCP criará a tarefa filha real vinculada à missão principal e acionará o despacho automático; não invente ID SCP nem declare despacho antes da confirmação.",
    "Só declare execution_complete=true com etapas, documentos, entregáveis e solicitações de filhas persistidos/conferidos. Anexe os arquivos à mensagem Manus.",
    "Emita <SOFIA_MISSION_UPDATE> com JSON válido: documents (type, documentKey, title, state, content), child_missions (opcional: key, title, description, missionClass), current_step_id, plan_step_ids, completed_step_ids, execution_complete. Nunca atualize TR/ORIGINAL_REQUEST.",
  ];

  const documentMetadata = missionContext.filter((document: any) => document.type !== "ORIGINAL_REQUEST").map(({ content: _content, ...metadata }: any) => metadata);
  const promptParts = [
    "Missão Sofia #" + task.id + ": " + task.title,
    currentTR?.content
      ? "O TR validado e integral da missão principal está anexado a esta mensagem como arquivo. Leia o anexo completo antes de planejar ou executar. O TR é a fonte normativa e seus limites são herdados pela tarefa filha; não o resuma, não o substitua e não solicite nova aprovação."
      : "Descrição da tarefa:\n" + (task.description ?? ""),
    "ESCOPO ESPECÍFICO DESTA TAREFA:\n" + (task.parentTaskId != null
      ? task.description?.trim() || "Sem instrução adicional além do TR."
      : "Missão principal: seguir o TR validado sem repetir a solicitação original."),
    "DOCS:\n" + JSON.stringify(documentMetadata),
    "CHECKLIST:\n" + JSON.stringify(missionInventoryCheck),
    workflowInstructions.join("\n"),
    "Formato: <SOFIA_MISSION_UPDATE>{\"documents\":[{\"type\":\"...\",\"documentKey\":\"...\",\"title\":\"...\",\"state\":\"...\",\"content\":\"...\"}],\"child_missions\":[{\"key\":\"C01\",\"title\":\"...\",\"description\":\"...\",\"missionClass\":\"OPERATIONAL\"}],\"current_step_id\":\"S01\",\"plan_step_ids\":[],\"completed_step_ids\":[],\"execution_complete\":false}</SOFIA_MISSION_UPDATE>",
    "Relate resultado, evidências e pendências ao final.",
  ];

  if (continuationContext) {
    const continuation = "CHECKPOINT/HISTÓRICO DE CONTINUIDADE:\n" + continuationContext.slice(0, 1200) + (continuationContext.length > 1200 ? "\n[Histórico reduzido por limite; consulte a versão persistida.]": "");
    promptParts.splice(promptParts.length - 1, 0, continuation);
  }

  // Include operational artifact contents only when the complete document fits.
  // Otherwise retain its version/state metadata and direct the executor to reconcile
  // the persisted source, rather than silently truncating a control document.
  const basePrompt = promptParts.join("\n\n");
  if (estimateManusPromptTokens(basePrompt) > MAX_MANUS_ESTIMATED_TOKENS) {
    throw new Error(
      "Pré-validação do dispatch: o contexto obrigatório excede o orçamento seguro de " +
      MAX_MANUS_ESTIMATED_TOKENS + " tokens estimados (" +
      estimateManusPromptTokens(basePrompt) + "). Nenhuma reserva de agente foi realizada.",
    );
  }

  let prompt = basePrompt;
  const optionalDocs = missionContext
    .filter((document: any) => operationalDocumentTypes.has(document.type) && document.content)
    .sort((a: any, b: any) => {
      const priority = ["CHECKPOINT", "HANDOFF", "BLUEPRINT", "ACTION_PLAN", "FR", "FOR", "OR"];
      return priority.indexOf(a.type) - priority.indexOf(b.type);
    });

  for (const document of optionalDocs) {
    const section = "ARTEFATO VIGENTE " + document.type + " / " + document.key +
      " (v" + document.version + ", " + document.state + "):\n" + document.content;
    const candidate = prompt + "\n\n" + section;
    if (estimateManusPromptTokens(candidate) <= MAX_MANUS_ESTIMATED_TOKENS) {
      prompt = candidate;
    }
  }

  const estimatedTokens = estimateManusPromptTokens(prompt);
  if (estimatedTokens > MAX_MANUS_ESTIMATED_TOKENS) {
    throw new Error(
      "Pré-validação do dispatch: as instruções operacionais excedem o orçamento de segurança para texto da API Manus (" +
      estimatedTokens + "/" + MAX_MANUS_ESTIMATED_TOKENS + " tokens estimados). O TR não é contabilizado aqui porque será anexado como arquivo.",
    );
  }
  return {
    text: prompt,
    attachments: currentTR?.content
      ? [{
        filename: "TR-Missao-" + task.id + "-v" + currentTR.version + ".md",
        content: currentTR.content,
        contentType: "text/markdown; charset=utf-8",
      }]
      : [],
  };
}

async function uploadManusPromptAttachment(
  token: string,
  attachment: ManusPromptAttachment,
): Promise<string> {
  const created = await manusRequest<ManusFileResponse>(token, "/file.upload", {
    method: "POST",
    body: JSON.stringify({ filename: attachment.filename }),
  });
  const fileId = created.file?.id;
  const uploadUrl = created.upload_url;
  if (!fileId || !uploadUrl) {
    throw new Error("A Manus não retornou file_id e upload_url para o anexo do TR.");
  }

  const uploadResponse = await fetch(uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": attachment.contentType },
    body: Buffer.from(attachment.content, "utf8"),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!uploadResponse.ok) {
    throw new Error("Falha ao enviar o TR para a Manus (HTTP " + uploadResponse.status + ").");
  }

  let detail: ManusFileResponse | null = null;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    detail = await manusRequest<ManusFileResponse>(
      token,
      "/file.detail?file_id=" + encodeURIComponent(fileId),
      { method: "GET" },
    );
    if (detail.file?.status === "uploaded" || detail.file?.status === "error") break;
    if (attempt < 4) await new Promise((resolve) => setTimeout(resolve, 500));
  }
  if (detail?.file?.status !== "uploaded") {
    throw new Error(
      "A Manus não confirmou o upload integral do TR (status: " +
      (detail?.file?.status ?? "desconhecido") + "). " +
      (detail?.file?.error_message ?? ""),
    );
  }
  return fileId;
}

export async function createManusTask(
  task: NonNullable<LocalTask>,
  continuationContext?: string,
  preparedPrompt?: string | PreparedManusTaskPayload,
) {
  if (!task.agentId) throw new Error("A missão precisa de um agente responsável antes da execução.");

  const credentials = await db.getManusCredentialsForAgent(task.agentId);
  const manusToken = credentials?.manusToken;
  if (!manusToken) {
    throw new Error("O agente não possui uma API key Manus configurada.");
  }

  const prepared = typeof preparedPrompt === "string"
    ? { text: preparedPrompt, attachments: [] as ManusPromptAttachment[] }
    : preparedPrompt ?? await prepareManusTaskPayload(task, continuationContext);
  const uploadedFileIds = await Promise.all(
    prepared.attachments.map((attachment) => uploadManusPromptAttachment(manusToken, attachment)),
  );
  const content = [
    { type: "text", text: prepared.text, visibility: "visible" },
    ...uploadedFileIds.map((fileId, index) => ({
      type: "file",
      file_id: fileId,
      filename: prepared.attachments[index].filename,
      mime_type: prepared.attachments[index].contentType.split(";")[0],
    })),
  ];
  const response = await manusRequest<ManusTaskResponse>(manusToken, "/task.create", {
    method: "POST",
    body: JSON.stringify({
      title: task.title,
      message: { content },
      interactive_mode: false,
      agent_profile: "standard",
      share_visibility: "private",
    }),
  });

  const manusTaskId = response.task_id;
  if (!manusTaskId) throw new Error("A API Manus não retornou task_id.");

  await db.updateTaskExecution(task.id, {
    manusTaskId,
    // A task_id proves submission, not executor acceptance. DISPATCHED remains
    // until task.detail confirms that Manus reports the execution as running.
    manusStatus: "dispatched",
  });

  return { manusTaskId, status: "dispatched" as const };
}

async function getManusTaskDetail(task: NonNullable<LocalTask>, token: string) {
  if (!task.manusTaskId) throw new Error("A tarefa não possui ID de execução Manus.");
  const response = await manusRequest<ManusTaskResponse>(
    token,
    `/task.detail?task_id=${encodeURIComponent(task.manusTaskId)}`,
    { method: "GET" },
  );
  if (!response.task?.status) throw new Error("A Manus não retornou o estado atual da execução.");
  return response.task;
}

/**
 * Interrompe a execução externa e confirma o estado via task.detail.
 * A pausa só é considerada concluída quando stopped e has_running_background_jobs=false.
 */
export async function stopManusTask(task: NonNullable<LocalTask>, allowAlreadyStopped = false) {
  if (!task.agentId || !task.manusTaskId) throw new Error("A tarefa não possui executor e execução Manus atribuídos.");
  const credentials = await db.getManusCredentialsForAgent(task.agentId);
  if (!credentials?.manusToken) throw new Error("O agente não possui uma API key Manus configurada.");

  const before = await getManusTaskDetail(task, credentials.manusToken);
  if (before.status === "stopped" && allowAlreadyStopped) {
    return {
      status: "stopped" as const,
      hasRunningBackgroundJobs: typeof before.has_running_background_jobs === "boolean"
        ? before.has_running_background_jobs
        : null,
    };
  }
  if (before.status !== "running") {
    throw new Error(`A execução Manus não está em estado running (estado atual: ${before.status}). Atualize a missão antes de tentar pausar.`);
  }

  await manusRequest<ManusTaskResponse>(credentials.manusToken, "/task.stop", {
    method: "POST",
    body: JSON.stringify({ task_id: task.manusTaskId }),
  });

  const after = await getManusTaskDetail(task, credentials.manusToken);
  if (after.status !== "stopped") {
    throw new Error(`A Manus aceitou a solicitação, mas o estado confirmado ainda é ${after.status}. A missão local não foi marcada como pausada.`);
  }

  return {
    status: "stopped" as const,
    hasRunningBackgroundJobs: typeof after.has_running_background_jobs === "boolean"
      ? after.has_running_background_jobs
      : null,
  };
}

export async function sendManusMessage(task: NonNullable<LocalTask>, text: string) {
  if (!task.agentId || !task.manusTaskId) throw new Error("A missão não possui execução Manus vinculada.");
  const credentials = await db.getManusCredentialsForAgent(task.agentId);
  if (!credentials?.manusToken) throw new Error("O agente não possui uma API key Manus configurada.");
  const response = await manusRequest<ManusTaskResponse>(credentials.manusToken, "/task.sendMessage", {
    method: "POST",
    body: JSON.stringify({
      task_id: task.manusTaskId,
      message: { content: [{ type: "text", text, visibility: "visible" }] },
    }),
  });
  const status = response.status;
  if (!response.request_id || (status !== "delivered" && status !== "pending_owner_review")) {
    throw new Error("A Manus não confirmou o recebimento da mensagem com um status reconhecido.");
  }
  return { requestId: response.request_id, status };
}

/**
 * Retoma uma execução previamente interrompida pelo operador.
 * Só envia task.sendMessage se task.detail confirmar stopped sem jobs em background.
 */
export async function resumeManusTask(task: NonNullable<LocalTask>) {
  if (!task.agentId || !task.manusTaskId) throw new Error("A tarefa não possui executor e execução Manus atribuídos.");
  const credentials = await db.getManusCredentialsForAgent(task.agentId);
  if (!credentials?.manusToken) throw new Error("O agente não possui uma API key Manus configurada.");

  const before = await getManusTaskDetail(task, credentials.manusToken);
  if (before.status === "running") {
    return { resumed: true, status: "running" as const };
  }
  if (before.status !== "stopped") {
    throw new Error(`A execução Manus não está stopped (estado atual: ${before.status}). Atualize a missão antes de tentar retomar.`);
  }
  if (before.has_running_background_jobs !== false) {
    throw new Error("A Manus não confirmou que os processos em segundo plano terminaram. A retomada foi bloqueada.");
  }

  await manusRequest<ManusTaskResponse>(credentials.manusToken, "/task.sendMessage", {
    method: "POST",
    body: JSON.stringify({
      task_id: task.manusTaskId,
      message: {
        content: [{
          type: "text",
          text: "Retome a execução desta tarefa a partir do último ponto concluído. Preserve o trabalho já realizado, não o repita e continue seguindo o escopo e as instruções originais.",
          visibility: "visible",
        }],
      },
    }),
  });

  const after = await getManusTaskDetail(task, credentials.manusToken);
  if (after.status === "error") {
    throw new Error("A Manus retornou erro ao retomar a execução.");
  }
  return {
    resumed: after.status === "running",
    status: after.status,
  };
}

const listMessagesAccountQueues = new Map<string, Promise<void>>();
const listMessagesLastRequestAt = new Map<string, number>();
const LIST_MESSAGES_MIN_INTERVAL_MS = 1_200;

async function waitForListMessagesRateLimit(token: string) {
  const accountKey = createHash("sha256").update(token).digest("hex");
  const previous = listMessagesAccountQueues.get(accountKey) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  listMessagesAccountQueues.set(accountKey, previous.then(() => current));

  await previous;
  try {
    const lastRequestAt = listMessagesLastRequestAt.get(accountKey) ?? 0;
    const waitMs = Math.max(0, LIST_MESSAGES_MIN_INTERVAL_MS - (Date.now() - lastRequestAt));
    if (waitMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
    listMessagesLastRequestAt.set(accountKey, Date.now());
  } finally {
    release();
  }
}

async function listManusMessages(
  task: NonNullable<LocalTask>,
  options: { limit?: number; allPages?: boolean; verbose?: boolean; token?: string } = {},
) {
  if (!task.agentId || !task.manusTaskId) return [];
  const token = options.token ?? (await db.getManusCredentialsForAgent(task.agentId))?.manusToken;
  if (!token) return [];

  const limit = Math.min(200, Math.max(1, options.limit ?? 20));
  const messages: ManusMessageEvent[] = [];
  const seenCursors = new Set<string>();
  let cursor: string | undefined;

  for (let page = 0; page < (options.allPages ? 100 : 1); page += 1) {
    const params = new URLSearchParams({ task_id: task.manusTaskId, order: "desc", limit: String(limit) });
    if (cursor) params.set("cursor", cursor);
    if (options.verbose) params.set("verbose", "true");
    await waitForListMessagesRateLimit(token);
    const response = await manusRequest<ManusMessagesResponse>(
      token,
      `/task.listMessages?${params.toString()}`,
      { method: "GET" },
    );
    messages.push(...(response.messages || []));
    if (!options.allPages || !response.has_more) return messages;
    if (!response.next_cursor || seenCursors.has(response.next_cursor)) {
      throw new Error("Paginação de mensagens Manus incompleta: cursor ausente ou repetido.");
    }
    seenCursors.add(response.next_cursor);
    cursor = response.next_cursor;
  }
  throw new Error("A tarefa Manus excedeu o limite de 100 páginas; a recuperação dos anexos não foi considerada completa.");
}

const MAX_MANUS_ARTIFACT_BYTES = 20 * 1024 * 1024;

function validateManusDownloadUrl(rawUrl: string) {
  const url = new URL(rawUrl);
  const hostname = url.hostname.toLowerCase();
  if (
    url.protocol !== "https:"
    || (hostname !== "manuscdn.com" && !hostname.endsWith(".manuscdn.com"))
    || (url.port && url.port !== "443")
    || url.username
    || url.password
  ) {
    throw new Error("URL de anexo Manus rejeitada: origem HTTPS não reconhecida.");
  }
  return url;
}

async function downloadManusAttachment(rawUrl: string) {
  let url = validateManusDownloadUrl(rawUrl);
  for (let redirectCount = 0; redirectCount <= 3; redirectCount += 1) {
    const response = await fetch(url.toString(), {
      method: "GET",
      redirect: "manual",
      signal: AbortSignal.timeout(60_000),
    });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get("location");
      if (!location || redirectCount === 3) throw new Error("Redirecionamento de download Manus inválido ou excessivo.");
      url = validateManusDownloadUrl(new URL(location, url).toString());
      continue;
    }
    if (!response.ok) throw new Error(`Download do anexo Manus falhou com HTTP ${response.status}.`);
    const contentLength = Number(response.headers.get("content-length") || 0);
    if (contentLength > MAX_MANUS_ARTIFACT_BYTES) throw new Error("Anexo Manus excede o limite atual de 20 MB.");
    const data = Buffer.from(await response.arrayBuffer());
    if (data.byteLength > MAX_MANUS_ARTIFACT_BYTES) throw new Error("Anexo Manus excede o limite atual de 20 MB.");
    if (data.byteLength === 0) throw new Error("Anexo Manus retornou arquivo vazio.");
    return data;
  }
  throw new Error("Não foi possível concluir o download do anexo Manus.");
}

async function missionRequiresFileArtifactAttachment(task: NonNullable<LocalTask>) {
  const missionRootId = await db.getMissionRootTaskId(task.id);
  if (missionRootId == null) return false;
  const documents = await db.getMissionDocumentsForTask(missionRootId, task.createdBy, false);
  const trDocument = documents.find((document: any) => document.typeKey === "TR" && document.documentKey === "TR");
  if (!trDocument?.latestVersion) return false;
  const stored = await db.getMissionDocumentVersionForTask(
    missionRootId,
    trDocument.id,
    trDocument.latestVersion.version,
    task.createdBy,
    false,
  );
  const trContent = typeof stored?.version?.content === "string" ? stored.version.content : "";
  return /\b(?:infogr[aá]fico|imagem|png|jpe?g|pdf|planilha|xlsx|csv|zip|vídeo|mp4|gif|svg)\b/i.test(trContent);
}

export async function persistManusTaskAttachments(task: NonNullable<LocalTask>, messages: ManusMessageEvent[]) {
  const attachments = messages.flatMap((message) =>
    message.type === "assistant_message"
      ? (message.assistant_message?.attachments || []).map((attachment) => ({ message, attachment }))
      : [],
  ).filter(({ attachment }) => Boolean(attachment.url));

  if (attachments.length === 0) {
    const required = await missionRequiresFileArtifactAttachment(task);
    if (required) {
      return {
        complete: false,
        persisted: 0,
        skipped: 0,
        errors: ["O TR vigente exige um entregável em arquivo, mas a Manus não forneceu nenhum anexo recuperável."],
      };
    }
    return { complete: true, persisted: 0, skipped: 0, errors: [] as string[] };
  }
  if (!task.agentId) return { complete: false, persisted: 0, skipped: 0, errors: ["Tarefa sem agente responsável."] };

  const ownerId = task.ownerUserId ?? task.createdBy;
  const agent = await db.getAgentById(task.agentId);
  if (!agent) {
    return { complete: false, persisted: 0, skipped: 0, errors: ["O agente atribuído à tarefa não foi encontrado."] };
  }

  let persisted = 0;
  let skipped = 0;
  const errors: string[] = [];
  for (const { message, attachment } of attachments) {
    try {
      const data = await downloadManusAttachment(attachment.url!);
      const filename = attachment.filename?.trim() || `manus-artifact-${attachment.file_uid || message.id || "unknown"}.bin`;
      const contentType = (attachment.content_type || "application/octet-stream").split(";")[0].trim().toLowerCase();
      const uploadInput = {
        ownerId,
        taskId: task.id,
        filename,
        contentType,
        data,
        sourceFileUid: attachment.file_uid,
        sourceVersionUid: attachment.version_uid,
        sourceMessageId: message.id,
        sourcePath: attachment.path,
      };
      const fallbackReference = buildTaskArtifactStorageReference(uploadInput);
      try {
        const result = await uploadTaskArtifact(uploadInput);
        if (result.alreadyExists) skipped += 1;
        else persisted += 1;
      } catch (storageError) {
        const githubFallback = await mirrorTaskArtifactToGitHub(
          task.id,
          fallbackReference.path,
          data,
          fallbackReference.contentHash,
        );
        if (githubFallback.status !== "synced") {
          const storageMessage = storageError instanceof Error ? storageError.message : String(storageError);
          throw new Error(
            `Bucket privado indisponível: ${storageMessage}; fallback GitHub também falhou: ${githubFallback.error || githubFallback.status}`,
          );
        }
        persisted += 1;
        console.warn(`[Manus] Artefato da tarefa SCP #${task.id} persistido no fallback GitHub: ${githubFallback.path}`);
      }
    } catch (error) {
      errors.push(`${attachment.filename || attachment.file_uid || "anexo"}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  if (persisted > 0) console.log(`[Manus] ${persisted} arquivo(s) persistido(s) no diretório da tarefa SCP #${task.id}.`);
  if (errors.length > 0) console.warn(`[Manus] Falha ao persistir ${errors.length} anexo(s) da tarefa SCP #${task.id}:`, errors);
  return { complete: errors.length === 0, persisted, skipped, errors };
}

function assistantText(message: ManusMessageEvent) {
  const content = message.assistant_message?.content;
  if (typeof content === "string") return content.trim();
  return (content || [])
    .filter((part) => part.type === "text" && part.text)
    .map((part) => part.text)
    .join("\n")
    .trim();
}

/**
 * Copia a conversa visível da tarefa Manus para o Message Manager do SCP.
 * IDs externos garantem idempotência; timestamp mantém a ordem apresentada pela Manus.
 */
const conversationSyncLocks = new Map<number, Promise<{ persisted: number; skipped: number; received: number }>>();
const conversationSyncLastAttemptAt = new Map<number, number>();
const CONVERSATION_SYNC_MIN_INTERVAL_MS = 5_000;
const TERMINAL_CONVERSATION_SYNC_INTERVAL_MS = 60_000;

async function syncOneManusConversation(
  executionTask: NonNullable<LocalTask>,
  conversationTaskId: number,
  allPages: boolean,
) {
  if (!executionTask.agentId || !executionTask.manusTaskId) {
    return { persisted: 0, skipped: 0, received: 0 };
  }
  const existing = conversationSyncLocks.get(executionTask.id);
  if (existing) return existing;

  const now = Date.now();
  const taskInterval = (executionTask.manusStatus ?? "").toLowerCase() === "stopped"
    ? TERMINAL_CONVERSATION_SYNC_INTERVAL_MS
    : CONVERSATION_SYNC_MIN_INTERVAL_MS;
  const lastAttempt = conversationSyncLastAttemptAt.get(executionTask.id) ?? 0;
  if (now - lastAttempt < taskInterval) {
    return { persisted: 0, skipped: 0, received: 0 };
  }
  conversationSyncLastAttemptAt.set(executionTask.id, now);

  const credentials = await db.getManusCredentialsForAgent(executionTask.agentId);
  const manusToken = credentials?.manusToken;
  if (!manusToken) return { persisted: 0, skipped: 0, received: 0 };

  const pending = (async () => {
    const events = await listManusMessages(executionTask, {
      limit: 200,
      allPages,
      verbose: true,
      token: manusToken,
    });
    const result = await persistManusConversationMessages(executionTask, events, conversationTaskId);
    await db.updateTaskExecution(executionTask.id, {});
    if (result.persisted > 0) {
      console.log(`[Manus] ${result.persisted} evento(s) sincronizado(s) na conversa da missão SCP #${conversationTaskId}, execução #${executionTask.id}.`);
    }
    return result;
  })();
  conversationSyncLocks.set(executionTask.id, pending);
  try {
    return await pending;
  } finally {
    conversationSyncLocks.delete(executionTask.id);
  }
}

/** Sincroniza todas as execuções Manus vinculadas à mesma conversa da missão-raiz. */
export async function syncManusConversationForTask(
  task: NonNullable<LocalTask>,
  options: { allPages?: boolean } = {},
) {
  const rootId = await db.getMissionRootTaskId(task.id);
  if (rootId == null) return { persisted: 0, skipped: 0, received: 0 };
  const rootTask = await db.getTaskById(rootId);
  if (!rootTask) return { persisted: 0, skipped: 0, received: 0 };
  const children = await db.getTasksByParentId(rootId);
  const executions = [rootTask, ...children.filter((child) => child.createdBy === rootTask.createdBy)].filter((candidate) =>
    Boolean(candidate.agentId && candidate.manusTaskId)
    && !["error", "completed", "waiting_credit", "execution_interrupted"].includes((candidate.manusStatus ?? "").toLowerCase())
  );

  const totals = { persisted: 0, skipped: 0, received: 0 };
  for (const execution of executions) {
    try {
      const result = await syncOneManusConversation(
        execution,
        rootId,
        options.allPages ?? !execution.lastSyncedAt,
      );
      totals.persisted += result.persisted;
      totals.skipped += result.skipped;
      totals.received += result.received;
    } catch (error) {
      console.warn(
        `[Manus] Falha ao sincronizar execução #${execution.id} na conversa da missão #${rootId}:`,
        error instanceof Error ? error.message : error,
      );
    }
  }
  return totals;
}

/** Polling de conversa independente da tela aberta; um ciclo por missão-raiz. */
let activeConversationSyncRunning = false;
export async function syncActiveManusConversations() {
  if (activeConversationSyncRunning) return [];
  activeConversationSyncRunning = true;
  try {
    const tasks = await db.getAllTasksGlobal();
    const roots = tasks.filter((task) => task.parentTaskId == null);
    const results = [];
    for (const root of roots) {
      const linked = [root, ...tasks.filter((task) => task.parentTaskId === root.id && task.createdBy === root.createdBy)]
        .some((task) =>
          Boolean(task.agentId && task.manusTaskId)
          && !["error", "completed", "waiting_credit", "execution_interrupted"].includes((task.manusStatus ?? "").toLowerCase())
        );
      if (!linked) continue;
      try {
        const result = await syncManusConversationForTask(root);
        if (result.persisted > 0) results.push({ taskId: root.id, ...result });
      } catch (error) {
        console.warn(`[Manus] Falha na sincronização contínua da conversa da missão #${root.id}:`, error instanceof Error ? error.message : error);
      }
    }
    return results;
  } finally {
    activeConversationSyncRunning = false;
  }
}

export async function persistManusConversationMessages(
  task: NonNullable<LocalTask>,
  events: ManusMessageEvent[],
  conversationTaskId?: number,
) {
  if (events.length === 0) return { persisted: 0, skipped: 0, received: 0 };
  if (!task.createdBy || !task.manusTaskId) {
    throw new Error("Tarefa Manus sem proprietário ou identificador externo.");
  }
  const rootTaskId = conversationTaskId ?? await db.getMissionRootTaskId(task.id);
  if (rootTaskId == null) throw new Error("Não foi possível resolver a missão-raiz para sincronizar a conversa.");

  const types = await db.getAllMessageTypes();
  const typeIdByName = new Map(types.map((item: any) => [
    String(item.name).toLowerCase().replace(/[\s_-]/g, ""),
    item.id,
  ]));
  const userTypeId = typeIdByName.get("message");
  const assistantTypeId = typeIdByName.get("reply");
  if (!userTypeId || !assistantTypeId) {
    throw new Error("Tipos Message/Reply não estão cadastrados no Message Manager.");
  }

  let persisted = 0;
  let skipped = 0;
  for (const event of [...events].reverse()) {
    if (!event.id) {
      if (["user_message", "assistant_message", "error_message"].includes(event.type || "")) {
        throw new Error("Evento de conversa Manus sem ID externo; sincronização incompleta.");
      }
      continue;
    }

    let content = "";
    let isAssistant = false;
    let typeId = userTypeId;
    if (event.type === "user_message") {
      content = String(event.user_message?.content || "");
    } else if (event.type === "assistant_message") {
      const assistantContent = event.assistant_message?.content;
      content = typeof assistantContent === "string"
        ? assistantContent
        : (assistantContent || [])
          .filter((part) => part.type === "text" && typeof part.text === "string")
          .map((part) => part.text)
          .join("\n");
      isAssistant = true;
      typeId = assistantTypeId;
    } else if (event.type === "error_message") {
      content = String(event.error_message?.content || "");
      isAssistant = true;
      typeId = assistantTypeId;
    } else if (event.type === "status_update") {
      const status = String(event.status_update?.agent_status || "unknown").toUpperCase();
      const detail = event.status_update?.brief || event.status_update?.description;
      content = `Estado Manus: ${status}${detail ? `\n${detail}` : ""}`;
      isAssistant = true;
      typeId = assistantTypeId;
    } else if (event.type === "tool_used") {
      const tool = event.tool_used?.tool || "ferramenta";
      const detail = event.tool_used?.brief || event.tool_used?.description;
      content = `Ação Manus: ${tool}${detail ? ` — ${detail}` : ""}`;
      isAssistant = true;
      typeId = assistantTypeId;
    } else if (event.type === "plan_update") {
      const steps = (event.plan_update?.steps || []).slice(0, 30);
      content = steps.length
        ? "Plano de execução atualizado:\n" + steps.map((step) => `- [${step.status || "sem estado"}] ${step.title || "Etapa sem título"}`).join("\n")
        : "Plano de execução atualizado.";
      isAssistant = true;
      typeId = assistantTypeId;
    } else if (event.type === "new_plan_step") {
      content = `Nova etapa no plano Manus: ${event.new_plan_step?.title || "Etapa sem título"}`;
      isAssistant = true;
      typeId = assistantTypeId;
    } else if (event.type === "structured_output_result") {
      content = event.structured_output_result?.success
        ? "Resultado estruturado da Manus concluído."
        : `Falha no resultado estruturado da Manus.${event.structured_output_result?.error ? `\n${event.structured_output_result.error}` : ""}`;
      isAssistant = true;
      typeId = assistantTypeId;
    } else if (event.type === "addon_interaction" && !event.addon_interaction?.sensitive) {
      content = event.addon_interaction?.title || event.addon_interaction?.info?.message || "A Manus solicitou uma interação.";
      isAssistant = true;
      typeId = assistantTypeId;
    } else {
      continue;
    }

    if (!content.trim()) continue;
    const timestamp = typeof event.timestamp === "number" && Number.isFinite(event.timestamp)
      ? new Date(event.timestamp)
      : event.created_at
        ? new Date(event.created_at)
        : new Date();
    if (Number.isNaN(timestamp.getTime())) {
      throw new Error(`Evento Manus ${event.id} contém timestamp inválido.`);
    }

    if (!isAssistant) {
      const reconciled = await db.reconcileManusOutboundMessage({
        taskId: rootTaskId,
        senderId: task.createdBy,
        content,
        externalMessageId: event.id,
        createdAt: timestamp,
      });
      if (reconciled) {
        persisted += 1;
        continue;
      }
    }

    const created = await db.createManusConversationMessage({
      taskId: rootTaskId,
      senderId: task.createdBy,
      typeId,
      content,
      isAssistant,
      externalMessageId: event.id,
      createdAt: timestamp,
    });
    if (created) persisted += 1;
    else skipped += 1;
  }

  return { persisted, skipped, received: events.length };
}

type MissionAgentUpdateResult = {
  updatedDocuments: number;
  createdChildTasks: number;
  missionContentComplete: boolean;
  awaitingChildTasks: boolean;
};

const AGENT_WRITABLE_DOCUMENT_TYPES = new Set(["BLUEPRINT", "FR", "OR", "FOR", "CHECKPOINT", "HANDOFF"]);
const DOCUMENT_STATES = new Set(["DRAFT", "READY", "ACTIVE", "PUBLISHED"]);

async function persistMissionAgentUpdates(task: NonNullable<LocalTask>, messages: ManusMessageEvent[]): Promise<MissionAgentUpdateResult> {
  if (!task.agentId) return { updatedDocuments: 0, createdChildTasks: 0, missionContentComplete: false, awaitingChildTasks: false };
  const missionRootId = await db.getMissionRootTaskId(task.id);
  if (missionRootId == null) throw new Error("Não foi possível resolver a missão raiz para persistir os artefatos do agente.");

  let documents: any[] = await db.getMissionDocumentsForTask(missionRootId, task.createdBy, false);
  const trDocument = documents.find((document: any) => document.typeKey === "TR" && document.documentKey === "TR");
  if (!trDocument?.latestVersion) throw new Error("TR vigente não encontrado para vincular os artefatos do agente.");
  const trVersion = await db.getMissionDocumentVersionForTask(
    missionRootId,
    trDocument.id,
    trDocument.latestVersion.version,
    task.createdBy,
    false,
  );
  if (!trVersion) throw new Error("Conteúdo da versão vigente do TR não está disponível.");

  let updatedDocuments = 0;
  let createdChildTasks = 0;
  let childMissionCreationComplete = true;
  let completionCandidate: any = null;
  const orderedMessages = [...messages].reverse();
  let pendingActionPlanUpdate: { content: string; messageId: string | null } | null = null;
  let actionPlanPersistenceFailed = false;

  for (const message of orderedMessages) {
    if (message.type !== "assistant_message") continue;
    const messageText = assistantText(message);
    if (!messageText) continue;
    const blocks = messageText.match(/<SOFIA_MISSION_UPDATE>[\s\S]*?<\/SOFIA_MISSION_UPDATE>/g) ?? [];
    for (const block of blocks) {
      let payload: any;
      try {
        const blockContent = block.slice("<SOFIA_MISSION_UPDATE>".length, -"</SOFIA_MISSION_UPDATE>".length);
        payload = JSON.parse(blockContent);
      } catch (error) {
        console.warn(`[Manus] Bloco SOFIA_MISSION_UPDATE inválido na missão ${task.id}; ignorado.`);
        continue;
      }
      if (typeof payload.execution_complete === "boolean") completionCandidate = payload;

      if (payload.child_missions !== undefined) {
        if (!Array.isArray(payload.child_missions) || payload.child_missions.length > 10 || (payload.child_missions.length > 0 && task.id !== missionRootId)) {
          childMissionCreationComplete = false;
          console.warn(`[Manus] Solicitação de missão filha inválida ou fora da missão raiz #${task.id}.`);
        } else {
          for (const childRequest of payload.child_missions) {
            const key = typeof childRequest?.key === "string" ? childRequest.key.trim().toUpperCase() : "";
            const childTitle = typeof childRequest?.title === "string" ? childRequest.title.trim() : "";
            const childDescription = typeof childRequest?.description === "string" ? childRequest.description.trim() : "";
            const allowedClasses = ["GOVERNANCE", "OPERATIONAL", "RESEARCH", "PRODUCT", "INFRASTRUCTURE", "OTHER"];
            const requestedClass = typeof childRequest?.missionClass === "string" ? childRequest.missionClass.toUpperCase() : "OPERATIONAL";
            const missionClass = allowedClasses.includes(requestedClass) ? requestedClass as
              "GOVERNANCE" | "OPERATIONAL" | "RESEARCH" | "PRODUCT" | "INFRASTRUCTURE" | "OTHER" : "OPERATIONAL";
            if (!/^[A-Z0-9_-]{1,32}$/.test(key) || !childTitle || !childDescription) {
              childMissionCreationComplete = false;
              console.warn(`[Manus] Solicitação de missão filha incompleta na missão #${task.id}; ignorada.`);
              continue;
            }
            try {
              const childResult = await db.createSystemChildTask({
                parentTaskId: missionRootId,
                ownerId: task.createdBy,
                key,
                title: childTitle,
                description: childDescription,
                missionClass,
              });
              if (childResult.created) createdChildTasks += 1;
              console.log(
                `[Manus] Missão filha SCP #${childResult.task.id} ${childResult.created ? "criada" : "já existente"} sob a missão #${missionRootId}; estado ${childResult.task.statusId}.`,
              );
            } catch (error) {
              childMissionCreationComplete = false;
              console.warn(
                `[Manus] Não foi possível criar a missão filha ${key} da missão #${task.id}:`,
                error instanceof Error ? error.message : error,
              );
            }
          }
        }
      }

      if (!Array.isArray(payload.documents)) continue;

      const documentOrder: Record<string, number> = {
        BLUEPRINT: 0,
        FR: 1,
        FOR: 2,
        OR: 3,
        CHECKPOINT: 4,
        HANDOFF: 5,
      };
      const hasStepOR = payload.documents.some(
        (item: any) => typeof item?.type === "string" && item.type.toUpperCase() === "OR",
      );
      const orderedDocuments = hasStepOR
        ? [...payload.documents].sort((a: any, b: any) => {
          const typeA = typeof a?.type === "string" ? a.type.toUpperCase() : "";
          const typeB = typeof b?.type === "string" ? b.type.toUpperCase() : "";
          return (documentOrder[typeA] ?? 2) - (documentOrder[typeB] ?? 2);
        })
        : payload.documents;

      for (const item of orderedDocuments) {
        const typeKey = typeof item?.type === "string" ? item.type.toUpperCase() : "";
        const documentKey = typeof item?.documentKey === "string" ? item.documentKey.trim() : "";
        const title = typeof item?.title === "string" && item.title.trim()
          ? item.title.trim().slice(0, 255)
          : `${typeKey} — ${task.title}`;
        let content = typeof item?.content === "string" ? item.content.trim() : "";
        if (typeKey === "ACTION_PLAN") {
          if (documentKey === "ACTION_PLAN" && content && content.length <= 100_000) {
            pendingActionPlanUpdate = { content, messageId: message.id ?? null };
          }
          continue;
        }
        if (typeKey === "BLUEPRINT") {
          try {
            content = validateMissionBlueprintContent(content);
          } catch (error) {
            console.warn(`[Manus] BP inválido para a missão ${task.id}; não será persistido:`, error instanceof Error ? error.message : error);
            continue;
          }
        }
        if (!AGENT_WRITABLE_DOCUMENT_TYPES.has(typeKey) || !documentKey || !content || documentKey.length > 128) continue;
        if (typeKey === "OR" && !documentKey.startsWith("OR-")) continue;
        if (typeKey === "BLUEPRINT" && documentKey !== "BLUEPRINT") continue;
        if (typeKey === "FR" && documentKey !== "FR") continue;
        if (typeKey === "FOR" && documentKey !== "FOR") continue;
        if (typeKey === "CHECKPOINT" && documentKey !== "CHECKPOINT") continue;
        if (content.length > 100_000) continue;

        const existing = documents.find((document: any) => document.documentKey === documentKey);
        // BP is immutable during step execution; it may be re-prepared only when its TR link/state is stale.
        if (typeKey === "BLUEPRINT" && existing
          && existing.latestVersion?.sourceDocumentVersionId === trVersion.version.id
          && ["READY", "ACTIVE"].includes(existing.latestVersion?.state)) continue;
        const requestedState = String(item.state || "").toUpperCase();
        const state = typeKey === "BLUEPRINT" || typeKey === "OR" || typeKey === "CHECKPOINT" || typeKey === "HANDOFF"
          ? (typeKey === "BLUEPRINT" ? "READY" : "PUBLISHED")
          : DOCUMENT_STATES.has(requestedState) ? requestedState : "DRAFT";
        const contentHash = createHash("sha256").update(content, "utf8").digest("hex");
        if (existing?.latestVersion) {
          const latest = await db.getMissionDocumentVersionForTask(
            missionRootId,
            existing.id,
            existing.latestVersion.version,
            task.createdBy,
            false,
          );
          const previousHash = latest?.version?.contentHash
            || (latest?.version?.content
              ? createHash("sha256").update(latest.version.content, "utf8").digest("hex")
              : null);
          if (previousHash === contentHash) continue;
        }

        const versionInput = {
          content,
          state,
          authorType: "AGENT" as const,
          authorAgentId: task.agentId,
          sourceDocumentVersionId: typeKey === "BLUEPRINT" || typeKey === "FR" ? trVersion.version.id : null,
          provenance: {
            origin: "MANUS_AGENT",
            taskId: task.id,
            manusTaskId: task.manusTaskId,
            sourceTRVersion: trDocument.latestVersion.version,
            stepId: payload.current_step_id ?? null,
            messageId: message.id ?? null,
          },
          changeSummary: typeof item.changeSummary === "string" && item.changeSummary.trim()
            ? item.changeSummary.trim()
            : `Atualização de ${typeKey} pelo agente executor`,
          contentHash,
          publishedAt: ["READY", "ACTIVE", "PUBLISHED"].includes(state) ? new Date() : null,
        };

        if (existing) {
          const createdVersion = await db.createMissionDocumentRevision({
            taskId: missionRootId,
            documentId: existing.id,
            ownerId: task.createdBy,
            canViewAll: false,
            version: versionInput,
          });
          existing.latestVersion = {
            id: createdVersion.id,
            version: createdVersion.version,
            state: createdVersion.state,
            authorType: createdVersion.authorType,
            createdAt: createdVersion.createdAt,
            publishedAt: createdVersion.publishedAt,
            sourceDocumentVersionId: createdVersion.sourceDocumentVersionId,
            changeSummary: createdVersion.changeSummary,
          };
        } else {
          const created = await db.createMissionDocumentWithVersion({
            taskId: missionRootId,
            ownerId: task.createdBy,
            canViewAll: false,
            typeKey,
            documentKey,
            title,
            version: versionInput,
          });
          documents.push({
            id: created.document.id,
            taskId: missionRootId,
            documentKey,
            title,
            typeKey,
            latestVersion: {
              id: created.version.id,
              version: created.version.version,
              state: created.version.state,
              authorType: created.version.authorType,
              createdAt: created.version.createdAt,
              publishedAt: created.version.publishedAt,
              sourceDocumentVersionId: created.version.sourceDocumentVersionId,
              changeSummary: created.version.changeSummary,
            },
          });
        }
        updatedDocuments += 1;
      }
    }
  }

  if (pendingActionPlanUpdate) {
    try {
      const actionPlanResult = await validateAndPersistMissionActionPlan({
        missionTaskId: missionRootId,
        ownerId: task.createdBy,
        authorAgentId: task.agentId,
        sourceTaskId: task.id,
        manusTaskId: task.manusTaskId ?? null,
        messageId: pendingActionPlanUpdate.messageId,
        rawContent: pendingActionPlanUpdate.content,
      });
      console.log(`[Manus] ACTION_PLAN v${actionPlanResult.version} do agente validado, registrado e materializado para a missão ${missionRootId}.`);
      const blueprintDocument = documents.find((document: any) => document.typeKey === "BLUEPRINT" && document.documentKey === "BLUEPRINT");
      const existingActionPlan = documents.find((document: any) => document.typeKey === "ACTION_PLAN" && document.documentKey === "ACTION_PLAN");
      const actionPlanMetadata = {
        id: actionPlanResult.documentId,
        taskId: missionRootId,
        documentKey: "ACTION_PLAN",
        title: "Plano de ação — " + task.title,
        typeKey: "ACTION_PLAN",
        latestVersion: {
          version: actionPlanResult.version,
          state: "APPROVED",
          sourceDocumentVersionId: blueprintDocument?.latestVersion?.id ?? null,
        },
      };
      if (existingActionPlan) existingActionPlan.latestVersion = actionPlanMetadata.latestVersion;
      else documents.push(actionPlanMetadata);
    } catch (error) {
      actionPlanPersistenceFailed = true;
      console.warn(`[Manus] ACTION_PLAN do agente não pôde ser processado para a missão ${missionRootId}:`, error instanceof Error ? error.message : error);
    }
  }

  // GitHub is an optional mirror only. Neither an HTTP failure nor an
  // unexpected exception in the mirror (including its sync-status bookkeeping)
  // may interrupt the canonical Supabase mission flow.
  try {
    const mirror = await mirrorMissionToGitHub(task.id);
    if (mirror.status !== "synced") {
      console.warn(
        `[Manus] Espelhamento GitHub pendente para a missão ${task.id}; os documentos permanecem no Supabase e o espelho não bloqueia a execução:`,
        mirror.error ?? mirror.status,
      );
    }
  } catch (error) {
    console.warn(
      `[Manus] Falha no espelhamento GitHub da missão ${task.id}; operação ignorada porque o GitHub é apenas fallback:`,
      error instanceof Error ? error.message : error,
    );
  }

  if (!completionCandidate || completionCandidate.execution_complete !== true) {
    return { updatedDocuments, createdChildTasks, missionContentComplete: false, awaitingChildTasks: false };
  }

  const planStepIds = Array.isArray(completionCandidate.plan_step_ids)
    ? completionCandidate.plan_step_ids.map((value: unknown) => String(value))
    : [];
  const completedStepIds = Array.isArray(completionCandidate.completed_step_ids)
    ? completionCandidate.completed_step_ids.map((value: unknown) => String(value))
    : [];
  const documentKeys = new Set(documents.map((document: any) => document.documentKey));
  const allStepsComplete = planStepIds.length > 0
    && planStepIds.every((stepId: string) => completedStepIds.includes(stepId)
      && documentKeys.has(`OR-${stepId}`)
      && documentKeys.has(`HANDOFF-${stepId}`));
  const latestByKey = new Map(documents.map((document: any) => [document.documentKey, document]));
  const actionPlanReady = task.id !== missionRootId
    || (documentKeys.has("ACTION_PLAN") && latestByKey.get("ACTION_PLAN")?.latestVersion?.state === "APPROVED");
  const requiredArtifactsExist = ["BLUEPRINT", "FR", "FOR", "CHECKPOINT"].every((key) => documentKeys.has(key))
    && actionPlanReady
    && ["READY", "ACTIVE"].includes(latestByKey.get("BLUEPRINT")?.latestVersion?.state)
    && ["ACTIVE", "PUBLISHED"].includes(latestByKey.get("FR")?.latestVersion?.state)
    && ["ACTIVE", "PUBLISHED"].includes(latestByKey.get("FOR")?.latestVersion?.state);
  const rootContentComplete = allStepsComplete && requiredArtifactsExist && childMissionCreationComplete && !actionPlanPersistenceFailed;
  const directChildren = task.id === missionRootId ? await db.getTasksByParentId(missionRootId) : [];
  const childStatusNames = await Promise.all(directChildren.map((child: any) => db.getTaskStatusNameById(child.statusId)));
  const awaitingChildTasks = rootContentComplete && directChildren.length > 0
    && childStatusNames.some((statusName: string | null | undefined) => statusName?.toUpperCase() !== "DONE");
  const missionContentComplete = rootContentComplete && !awaitingChildTasks;
  return {
    updatedDocuments,
    createdChildTasks,
    missionContentComplete,
    awaitingChildTasks,
  };
}

function assistantSignature(message: ManusMessageEvent, text: string) {
  return message.id ? `id:${message.id}` : `content:${text}`;
}

/** Retorna somente uma resposta assistant que não existia no snapshot anterior. */
export function findNewAssistantReply(before: ManusMessageEvent[], after: ManusMessageEvent[]) {
  const previousCounts = new Map<string, number>();
  for (const message of before) {
    if (message.type !== "assistant_message") continue;
    const text = assistantText(message);
    if (!text) continue;
    const signature = assistantSignature(message, text);
    previousCounts.set(signature, (previousCounts.get(signature) || 0) + 1);
  }

  for (const message of after) {
    if (message.type !== "assistant_message") continue;
    const text = assistantText(message);
    if (!text) continue;
    const signature = assistantSignature(message, text);
    const previousCount = previousCounts.get(signature) || 0;
    if (previousCount > 0) {
      previousCounts.set(signature, previousCount - 1);
      continue;
    }
    return text;
  }
  return null;
}

/** Encaminha uma mensagem do SCP para a tarefa Manus e aguarda uma resposta nova. */
export async function sendManusMessageAndWait(task: NonNullable<LocalTask>, text: string) {
  const before = await listManusMessages(task);
  await sendManusMessage(task, text);

  for (let attempt = 0; attempt < 8; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    const messages = await listManusMessages(task);
    const answer = findNewAssistantReply(before, messages);
    if (answer) return answer;
  }

  return null;
}

export async function getManusCheckpoint(task: NonNullable<LocalTask>) {
  return (await listManusMessages(task))
    .filter((item) => item.type === "assistant_message" && item.assistant_message?.content)
    .map((item) => assistantText(item))
    .join("\n\n")
    .slice(0, 18000);
}

export async function syncAgentCredits(agentId: number) {
  const credentials = await db.getManusCredentialsForAgent(agentId);
  if (!credentials?.manusToken) {
    throw new Error("O agente não possui uma API key Manus configurada.");
  }

  const response = await manusRequest<ManusTaskResponse & {
    request_id?: string;
    total_credits?: unknown;
    data?: unknown;
  }>(
    credentials.manusToken,
    "/usage.availableCredits",
    { method: "GET" },
  );
  const data = response.data;
  const dataObject = data && typeof data === "object" && !Array.isArray(data)
    ? data as Record<string, unknown>
    : null;
  // Manus currently returns total_credits at the top level. Accept the
  // nested data shape as a backward-compatible variant.
  const credits = response.total_credits ?? dataObject?.total_credits;
  if (typeof credits !== "number" || !Number.isFinite(credits)) {
    const topLevelKeys = Object.keys(response).sort().join(", ") || "(nenhuma)";
    const dataType = Array.isArray(data) ? "array" : data === null ? "null" : typeof data;
    const dataKeys = dataObject ? Object.keys(dataObject).sort().join(", ") || "(nenhuma)" : "(indisponível)";
    const creditsType = credits === null ? "null" : typeof credits;
    const requestId = response.request_id || "(não informado)";
    throw new Error(
      `Resposta de créditos Manus sem total_credits numérico. request_id=${requestId}; top_level_keys=[${topLevelKeys}]; data_type=${dataType}; data_keys=[${dataKeys}]; total_credits_type=${creditsType}.`,
    );
  }

  await db.updateAgentCredits(agentId, credits);
  return credits;
}

export async function syncAllAgentCredits() {
  const agents = await db.getAllAgentsGlobal();
  const results: Array<{
    agentId: number;
    ok: boolean;
    creditsRemaining?: number;
    error?: string;
    skipped?: boolean;
    reason?: string;
  }> = [];

  for (const agent of agents) {
    // Manus has explicitly rejected this credential. Do not retry it on every
    // five-minute credit poll; updating the agent's credential resets the
    // connection state to "configured" and makes it eligible for validation.
    if (agent.connectionStatus === "invalid_credential") {
      results.push({
        agentId: agent.id,
        ok: true,
        skipped: true,
        reason: "invalid_credential",
      });
      continue;
    }

    try {
      const creditsRemaining = await syncAgentCredits(agent.id);
      results.push({ agentId: agent.id, ok: true, creditsRemaining });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (/\b401\b|invalid api key|unauthorized/i.test(message)) {
        await db.markAgentCredentialInvalid(agent.id, message).catch((recordError) =>
          console.warn(`[Manus] Não foi possível registrar credencial inválida do agente ${agent.id}:`, recordError),
        );
      } else {
        await db.recordAgentCreditSyncError(agent.id, message).catch((recordError) =>
          console.warn(`[Manus] Não foi possível registrar falha de atualização de créditos do agente ${agent.id}:`, recordError),
        );
      }
      results.push({ agentId: agent.id, ok: false, error: message });
      console.warn(`[Manus] Não foi possível atualizar créditos do agente ${agent.id}: ${message}`);
    }
  }

  return results;
}

async function updateTaskStatusAndMirror(taskId: number, statusId: number) {
  await db.updateTaskStatus(taskId, statusId);
  try {
    await mirrorMissionToGitHub(taskId);
  } catch (error) {
    console.warn(`[Manus] Não foi possível espelhar a mudança de status da missão ${taskId} no GitHub:`, error instanceof Error ? error.message : error);
  }
}

async function syncRunningTask(task: NonNullable<LocalTask>) {
  if (!task.agentId || !task.manusTaskId) return null;
  const credentials = await db.getManusCredentialsForAgent(task.agentId);
  if (!credentials?.manusToken) return null;

  const response = await manusRequest<ManusTaskResponse>(
    credentials.manusToken,
    `/task.detail?task_id=${encodeURIComponent(task.manusTaskId)}`,
    { method: "GET" },
  );
  const externalTask = response.task;
  if (!externalTask?.status) return null;

  const normalizedStatus = externalTask.status.toLowerCase();

  if (task.manusStatus === "dispatched" && normalizedStatus === "running") {
    await db.updateTaskExecution(task.id, {
      manusStatus: "running",
      continuationContext: null,
      completedAt: null,
    });
    await updateTaskStatusAndMirror(task.id, await db.getTaskStatusIdByName("PROGRESS"));
    console.log(`[Manus] Missão ${task.id} aceita pelo executor; estado DISPATCHED → PROGRESS.`);
  }

  if (task.manusStatus === "manual_resume_pending" && normalizedStatus === "running") {
    const progressStatusId = await db.getTaskStatusIdByName("PROGRESS");
    await db.updateTaskExecution(task.id, {
      manusStatus: "running",
      continuationContext: null,
      completedAt: null,
    });
    await updateTaskStatusAndMirror(task.id, progressStatusId);
    // Continue through message capture: resumption may have produced files before this poll.
  }

  // Recupera anexos durante a execução; na parada terminal percorre todas as páginas.
  // Em pausa manual com jobs ainda ativos, aguarda a confirmação antes da varredura final.
  let messages: ManusMessageEvent[] = [];
  let messagesAvailable = false;
  let messageSyncComplete = true;
  let artifactSyncComplete = false;
  const deferArtifactScan = task.manusStatus === "manual_pause_pending"
    && normalizedStatus === "stopped"
    && externalTask.has_running_background_jobs !== false;
  if (deferArtifactScan) {
    artifactSyncComplete = true;
  } else {
    try {
      messages = await listManusMessages(task, {
        limit: 200,
        // Include visible activity events (tool use and plan updates), but never reasoning.
        allPages: true,
        verbose: true,
      });
      messagesAvailable = true;
      try {
        const conversationResult = await persistManusConversationMessages(task, messages);
        if (conversationResult.persisted > 0) {
          console.log(`[Manus] ${conversationResult.persisted} mensagem(ns) da conversa persistida(s) no SCP para tarefa #${task.id}.`);
        }
      } catch (conversationError) {
        messageSyncComplete = false;
        console.warn(`[Manus] Falha ao persistir a conversa da tarefa #${task.id}:`, conversationError instanceof Error ? conversationError.message : conversationError);
      }
      // A tarefa pode terminar enquanto o SCP ainda registra DISPATCHED.
      // A reconciliação terminal também precisa recuperar e validar seus anexos.
      const artifactSyncEnabled = ["dispatched", "running", "manual_pause_pending", "manual_resume_pending", "artifact_sync_pending"].includes(task.manusStatus ?? "");
      if (artifactSyncEnabled) {
        const artifactResult = await persistManusTaskAttachments(task, messages);
        artifactSyncComplete = artifactResult.complete;
      } else {
        // Não retroaplicar a nova rotina a estados legados de reconciliação documental.
        artifactSyncComplete = true;
      }
    } catch (error) {
      artifactSyncComplete = false;
      console.warn(`[Manus] Não foi possível recuperar/persistir anexos da tarefa ${task.id}:`, error instanceof Error ? error.message : error);
    }
  }

  // Uma pausa solicitada pelo operador não pode ser confundida com conclusão.
  // Só finaliza em PAUSED quando a Manus confirma stopped e nenhum job em background.
  if (task.manusStatus === "manual_pause_pending") {
    if (normalizedStatus === "stopped" && externalTask.has_running_background_jobs === false) {
      if (!artifactSyncComplete || !messageSyncComplete) {
        await db.updateTaskExecution(task.id, {
          manusStatus: "manual_pause_pending",
          creditsUsed: typeof externalTask.credit_usage === "number" ? externalTask.credit_usage : undefined,
          completedAt: null,
        });
        await updateTaskStatusAndMirror(task.id, await db.getTaskStatusIdByName("PAUSED"));
        return { taskId: task.id, manusStatus: "manual_pause_pending", creditsUsed: externalTask.credit_usage ?? null };
      }
      const pausedStatusId = await db.getTaskStatusIdByName("PAUSED");
      await db.updateTaskExecution(task.id, {
        manusStatus: "stopped",
        creditsUsed: typeof externalTask.credit_usage === "number" ? externalTask.credit_usage : undefined,
        completedAt: null,
      });
      await updateTaskStatusAndMirror(task.id, pausedStatusId);
      return { taskId: task.id, manusStatus: "stopped", creditsUsed: externalTask.credit_usage ?? null };
    }
    if (normalizedStatus === "error") {
      if (!artifactSyncComplete || !messageSyncComplete) {
        await db.updateTaskExecution(task.id, {
          manusStatus: "manual_pause_pending",
          creditsUsed: typeof externalTask.credit_usage === "number" ? externalTask.credit_usage : undefined,
          completedAt: null,
        });
        await updateTaskStatusAndMirror(task.id, await db.getTaskStatusIdByName("PAUSED"));
        return { taskId: task.id, manusStatus: "manual_pause_pending", creditsUsed: externalTask.credit_usage ?? null };
      }
      const failStatusId = await db.getTaskStatusIdByName("FAIL");
      await db.updateTaskExecution(task.id, {
        manusStatus: "error",
        completedAt: new Date(),
      });
      await updateTaskStatusAndMirror(task.id, failStatusId);
      return { taskId: task.id, manusStatus: "error", creditsUsed: externalTask.credit_usage ?? null };
    }
    await db.updateTaskExecution(task.id, {
      manusStatus: "manual_pause_pending",
      creditsUsed: typeof externalTask.credit_usage === "number" ? externalTask.credit_usage : undefined,
      completedAt: null,
    });
    return { taskId: task.id, manusStatus: "manual_pause_pending", creditsUsed: externalTask.credit_usage ?? null };
  }

  let agentUpdate: MissionAgentUpdateResult = {
    updatedDocuments: 0,
    createdChildTasks: 0,
    missionContentComplete: false,
    awaitingChildTasks: false,
  };
  if (artifactSyncComplete) {
    try {
      if (!messagesAvailable) throw new Error("Mensagens Manus não disponíveis para reconciliar os documentos da missão.");
      agentUpdate = await persistMissionAgentUpdates(task, messages);
      if (agentUpdate.updatedDocuments > 0) {
        console.log(`[Manus] ${agentUpdate.updatedDocuments} artefato(s) persistido(s) para a missão ${task.id}.`);
      }
    } catch (error) {
      console.warn(`[Manus] Não foi possível persistir os artefatos da missão ${task.id}:`, error instanceof Error ? error.stack : error);
    }
  } else {
    console.warn(`[Manus] Documentos da missão ${task.id} aguardam confirmação da persistência dos anexos; OR/CHECKPOINT/HANDOFF não serão gravados neste ciclo.`);
  }

  let isDone = false;
  let isFailed = false;
  let waitingForCredits = false;
  if (normalizedStatus === "stopped" || normalizedStatus === "error") {
    // Terminal externo sozinho não prova conclusão; também pode indicar esgotamento de créditos.
    if (externalTask.has_running_background_jobs !== false) return null;
    if (!artifactSyncComplete) {
      await db.updateTaskExecution(task.id, {
        manusStatus: "artifact_sync_pending",
        creditsUsed: typeof externalTask.credit_usage === "number" ? externalTask.credit_usage : undefined,
        completedAt: null,
      });
      await updateTaskStatusAndMirror(task.id, await db.getTaskStatusIdByName("PAUSED"));
      return { taskId: task.id, manusStatus: "artifact_sync_pending", creditsUsed: externalTask.credit_usage ?? null };
    }

    if (normalizedStatus === "stopped" && agentUpdate.awaitingChildTasks) {
      await db.updateTaskExecution(task.id, {
        manusStatus: "awaiting_child_tasks",
        creditsUsed: typeof externalTask.credit_usage === "number" ? externalTask.credit_usage : undefined,
        completedAt: null,
      });
      await updateTaskStatusAndMirror(task.id, await db.getTaskStatusIdByName("PROGRESS"));
      return { taskId: task.id, manusStatus: "awaiting_child_tasks", creditsUsed: externalTask.credit_usage ?? null };
    }

    if (agentUpdate.missionContentComplete) {
      isDone = true;
    } else {
      let knownCredits: number | null = null;
      try {
        knownCredits = await syncAgentCredits(task.agentId);
      } catch (error) {
        const currentAgent = await db.getAgentById(task.agentId).catch(() => null);
        knownCredits = currentAgent?.creditsRemaining == null ? null : Number(currentAgent.creditsRemaining);
        console.warn(`[Manus] Consulta de créditos indisponível para a missão ${task.id}; usando apenas o último saldo conhecido.`, error instanceof Error ? error.message : error);
      }

      if (knownCredits === null || !Number.isFinite(knownCredits)) {
        await db.updateTaskExecution(task.id, {
          manusStatus: "completion_check_pending",
          creditsUsed: typeof externalTask.credit_usage === "number" ? externalTask.credit_usage : undefined,
          completedAt: null,
        });
        await updateTaskStatusAndMirror(task.id, await db.getTaskStatusIdByName("PAUSED"));
        return { taskId: task.id, manusStatus: "completion_check_pending", creditsUsed: externalTask.credit_usage ?? null };
      }

      if (knownCredits <= 0) {
        waitingForCredits = true;
      } else if (normalizedStatus === "error") {
        isFailed = true;
      } else {
        // Manus stopped before mission completion despite positive credits:
        // treat the executor as unavailable, remove it from the queue, and let
        // the monitor hand the preserved checkpoint to the next eligible agent.
        await db.updateAgentStatus(task.agentId, "offline");
        await db.removeAgentFromEligibilityPool(task.agentId);
        const eventType = await db.getOrCreateActivityEventType("agent_execution_interrupted");
        await db.createActivityLog({
          agentId: task.agentId,
          taskId: task.id,
          eventTypeId: eventType.id,
          details: `Execução Manus ${task.manusTaskId} parou antes da conclusão com saldo positivo (${knownCredits} créditos). Agente indisponibilizado; a missão será retomada por outro agente com checkpoint preservado.`,
        });
        await db.updateTaskExecution(task.id, {
          manusStatus: "execution_interrupted",
          creditsUsed: typeof externalTask.credit_usage === "number" ? externalTask.credit_usage : undefined,
          completedAt: null,
        });
        await updateTaskStatusAndMirror(task.id, await db.getTaskStatusIdByName("PAUSED"));
        return { taskId: task.id, manusStatus: "execution_interrupted", creditsUsed: externalTask.credit_usage ?? null };
      }
    }
  }
  const doneStatusId = isDone ? await db.getTaskStatusIdByName("DONE") : null;
  const pausedStatusId = waitingForCredits ? await db.getTaskStatusIdByName("PAUSED") : null;
  const failStatusId = isFailed ? await db.getTaskStatusIdByName("FAIL") : null;
  // Keep polling a submitted task every heartbeat until Manus confirms "running".
  // Intermediate external states such as queued/created are not executor acceptance.
  const persistedManusStatus = waitingForCredits
    ? "waiting_credit"
    : task.manusStatus === "dispatched" && normalizedStatus !== "running"
      ? "dispatched"
      : normalizedStatus;

  await db.updateTaskExecution(task.id, {
    manusStatus: persistedManusStatus,
    continuationContext: normalizedStatus === "running" || isDone ? null : undefined,
    creditsUsed: typeof externalTask.credit_usage === "number" ? externalTask.credit_usage : undefined,
    completedAt: isDone || isFailed ? new Date() : waitingForCredits ? null : undefined,
  });
  if (doneStatusId || failStatusId || pausedStatusId) {
    await updateTaskStatusAndMirror(task.id, doneStatusId || failStatusId || pausedStatusId!);
  }

  return { taskId: task.id, manusStatus: persistedManusStatus, creditsUsed: externalTask.credit_usage ?? null };
}

/**
 * Closes a root mission only after every direct child task has reached DONE.
 * The parent remains PROGRESS while its approved ACTION_PLAN units are pending.
 */
export async function syncAwaitingChildTaskMissions() {
  const tasks = (await db.getAllTasksGlobal()).filter((task: any) =>
    task.parentTaskId == null && task.manusStatus === "awaiting_child_tasks"
  );
  const doneStatusId = await db.getTaskStatusIdByName("DONE");
  const results: Array<{ taskId: number; completed: boolean }> = [];

  for (const parent of tasks) {
    const children = await db.getTasksByParentId(parent.id);
    if (children.length === 0) {
      results.push({ taskId: parent.id, completed: false });
      continue;
    }
    const statuses = await Promise.all(children.map((child: any) => db.getTaskStatusNameById(child.statusId)));
    if (!statuses.every((statusName: string | null | undefined) => statusName?.toUpperCase() === "DONE")) {
      results.push({ taskId: parent.id, completed: false });
      continue;
    }
    const currentStatus = await db.getTaskStatusNameById(parent.statusId);
    if (currentStatus?.toUpperCase() !== "PROGRESS") {
      results.push({ taskId: parent.id, completed: false });
      continue;
    }
    await db.updateTaskExecution(parent.id, { manusStatus: "stopped", completedAt: new Date() });
    await updateTaskStatusAndMirror(parent.id, doneStatusId);
    results.push({ taskId: parent.id, completed: true });
    console.log("[Manus] Missão raiz " + parent.id + " concluída após todas as tarefas-filhas chegarem a DONE.");
  }
  return results;
}

export async function syncCompletedManusTaskReports(limit = 20) {
  const doneStatusId = await db.getTaskStatusIdByName("DONE");
  const reportType = await db.getOrCreateMessageType("Report");
  const candidates = (await db.getAllTasksGlobal())
    .filter((task) =>
      task.statusId === doneStatusId
      && Boolean(task.manusTaskId)
      && task.manusStatus === "stopped"
    )
    .slice(0, limit);

  const results: Array<{ taskId: number; persisted: boolean; reason?: string }> = [];
  for (const task of candidates) {
    try {
      const localMessages = await db.getMessagesByTaskId(task.id);
      if (localMessages.some((message) => message.isAssistant && message.typeId === reportType.id)) {
        results.push({ taskId: task.id, persisted: false, reason: "report_already_persisted" });
        continue;
      }

      const externalMessages = await listManusMessages(task);
      const finalReport = externalMessages.find((message) =>
        message.type === "assistant_message" && assistantText(message).length > 0
      );
      const content = finalReport ? assistantText(finalReport) : "";
      if (!content) {
        results.push({ taskId: task.id, persisted: false, reason: "manus_report_not_available" });
        continue;
      }

      await db.createMessage({
        taskId: task.id,
        senderId: task.createdBy,
        typeId: reportType.id,
        content,
        isAssistant: true,
      });
      results.push({ taskId: task.id, persisted: true });
      console.log(`[Manus] Relatório final recuperado e persistido para tarefa SCP #${task.id}.`);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      results.push({ taskId: task.id, persisted: false, reason });
      console.warn(`[Manus] Não foi possível recuperar o relatório da tarefa SCP #${task.id}:`, reason);
    }
  }

  return results;
}

export async function syncDispatchedManusTasks() {
  const tasks = (await db.getAllTasksGlobal()).filter((task) =>
    task.manusStatus === "dispatched" && Boolean(task.manusTaskId)
  );
  const results = [];
  for (const task of tasks) {
    try {
      const result = await syncRunningTask(task);
      if (result) results.push(result);
    } catch (error) {
      console.warn(`[Manus] Falha ao confirmar despacho da tarefa ${task.id}:`, error instanceof Error ? error.message : error);
    }
  }
  return results;
}

export async function syncRunningManusTasks() {
  const tasks = (await db.getAllTasksGlobal()).filter((task) =>
    task.manusStatus !== "dispatched"
    && task.manusTaskId
    && task.manusStatus !== "stopped"
    && task.manusStatus !== "error"
    && task.manusStatus !== "waiting_credit"
    && task.manusStatus !== "execution_interrupted"
    && task.manusStatus !== "awaiting_child_tasks"
  );
  const results = [];

  for (const task of tasks) {
    try {
      const result = await syncRunningTask(task);
      if (result) results.push(result);
    } catch (error) {
      console.warn(`[Manus] Falha ao sincronizar tarefa local ${task.id}:`, error instanceof Error ? error.message : error);
    }
  }

  return results;
}
