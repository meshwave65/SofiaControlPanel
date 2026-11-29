import { createHash } from "node:crypto";
import * as db from "./db";
import { buildTaskArtifactStorageReference, uploadTaskArtifact } from "./controlPanelStorage";
import { validateMissionBlueprintContent } from "./missionBlueprint";
import { mirrorMissionToGitHub, mirrorTaskArtifactToGitHub } from "./githubMissionMirror";

const MANUS_API_BASE = "https://api.manus.ai/v2";
const REQUEST_TIMEOUT_MS = 30_000;

type ManusTaskResponse = {
  ok?: boolean;
  task_id?: string;
  task?: {
    id?: string;
    status?: string;
    credit_usage?: number;
    has_running_background_jobs?: boolean;
  };
  error?: { code?: string; message?: string };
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

export async function createManusTask(task: NonNullable<LocalTask>, continuationContext?: string) {
  if (!task.agentId) throw new Error("A missão precisa de um agente responsável antes da execução.");

  const credentials = await db.getManusCredentialsForAgent(task.agentId);
  if (!credentials?.manusToken) {
    throw new Error("O agente não possui uma API key Manus configurada.");
  }

  const missionRootId = await db.getMissionRootTaskId(task.id);
  const missionDocs = missionRootId == null
    ? []
    : await db.getMissionDocumentsForTask(missionRootId, task.createdBy, false);
  const missionContext = await Promise.all(missionDocs.map(async (document: any) => {
    if (!document.latestVersion) {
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
    const stored = await db.getMissionDocumentVersionForTask(
      missionRootId!,
      document.id,
      document.latestVersion.version,
      task.createdBy,
      false,
    );
    return {
      type: document.typeKey,
      key: document.documentKey,
      version: document.latestVersion.version,
      versionId: document.latestVersion.id,
      state: document.latestVersion.state,
      sourceDocumentVersionId: document.latestVersion.sourceDocumentVersionId ?? null,
      content: stored?.version?.content?.slice(0, 16000) ?? null,
    };
  }));
  const currentTR = missionContext.find((document: any) => document.type === "TR" && document.key === "TR");
  const currentBP = missionContext.find((document: any) => document.type === "BLUEPRINT" && document.key === "BLUEPRINT");
  const currentFR = missionContext.find((document: any) => document.type === "FR" && document.key === "FR");
  const currentFOR = missionContext.find((document: any) => document.type === "FOR" && document.key === "FOR");
  const operationalDocumentTypes = new Set(["BLUEPRINT", "FR", "FOR", "CHECKPOINT", "HANDOFF", "OR"]);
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
    existingORCount,
    initialProtocolMissing: [
      !checkpointPresent ? "CHECKPOINT" : null,
      handoffCount === 0 ? "HANDOFF" : null,
      !currentBP ? "BLUEPRINT" : currentBP.sourceDocumentVersionId !== currentTR?.versionId ? "BLUEPRINT_REVIEW" : null,
      !currentFR ? "FR" : currentFR.sourceDocumentVersionId !== currentTR?.versionId ? "FR_REVIEW" : null,
      !currentFOR ? "FOR" : null,
    ].filter(Boolean),
  };

  const workflowInstructions = [
    "PROTOCOLO OBRIGATÓRIO DE MISSÃO SOFIA:",
    "0. A aprovação do TR vigente é a autorização humana suficiente para o despacho. A missão já foi delegada a você para execução: nunca a mantenha PAUSED/STAGED aguardando BP, FR, CHECKPOINT, HANDOFF ou FOR; nunca solicite ao operador que gere esses documentos ou libere novamente a missão. Todos esses artefatos operacionais são responsabilidade do agente executor após o recebimento.",
    "1. Confira o inventário documental, as versões e a proveniência. A versão vigente do TR deve estar VALIDATED/ACTIVE/REORIENTED. Use o CHECKLIST DE INVENTÁRIO fornecido pelo SCP: se não houver nenhum artefato operacional (CHECKPOINT, HANDOFF, BLUEPRINT, FR, FOR ou OR), e existirem apenas a solicitação original e o TR, classifique como NOVA MISSÃO. Se houver qualquer artefato operacional, classifique como CONTINUIDADE. Se o TR não estiver validado, registre a inconsistência e não invente autorização.",
    "2. Em NOVA MISSÃO, crie e persista os documentos iniciais nesta ordem obrigatória, antes de executar qualquer etapa: (1) CHECKPOINT inicial, registrando recebimento, estado e ponto de partida; (2) HANDOFF inicial, registrando contexto, responsabilidade assumida e próxima ação; (3) BP/BLUEPRINT, derivado do TR aprovado e vinculado à versão exata, em state READY; (4) FR, relatório informativo inicial, vinculado à versão exata do TR, em state DRAFT; (5) FOR, relatório operacional inicial, em state DRAFT. O FR e o FOR também são elaborados e mantidos por você, nunca pelo sistema. Não invente ORs ou resultados anteriores. A criação desses documentos não exige nova aprovação do operador. O BP deve usar exatamente estes títulos próprios, em linhas separadas e nesta ordem: Objetivo operacional; Escopo executável; Exclusões e premissas; Etapas e unidades de trabalho; Dependências e paralelismo; Perfil/capacidade do executor; Entradas e contexto autorizado; Restrições e riscos; Critérios objetivos de aceite; Evidências exigidas; Validação e consolidação; Contingência; Bloqueios e gates pendentes. Cada seção deve conter conteúdo. Na última seção, declare literalmente BLOQUEIOS NÃO RESOLVIDOS: NENHUM somente se não houver bloqueios reais; caso contrário, liste os bloqueios sem declarar ausência deles.",
    "3. Em CONTINUIDADE, leia e reconcilie todos os artefatos existentes, versões, estados, ORs e checkpoints. Preserve o histórico e não recrie documentos válidos. Se faltar algum artefato inicial ou seu vínculo estiver incorreto, crie/revise somente o necessário, respeitando a ordem CHECKPOINT, HANDOFF, BP, FR, FOR. Se o BP ou FR não estiver vinculado à versão vigente aprovada do TR, corrija-o antes de continuar. Depois de alinhados, não altere TR nem BP durante a execução.",
    "4. Somente depois de persistir e conferir os documentos iniciais, execute sequencialmente as etapas do BP. Antes de cada etapa, revise TR, BP, FR, FOR, CHECKPOINT, HANDOFF e o OR da etapa anterior; confirme objetivo e critérios de aceite.",
    "5. Ao concluir cada etapa, produza um OR próprio daquela etapa, atualize o FR com evolução/resultados, atualize o FOR com problemas/soluções/aprendizados e grave CHECKPOINT e HANDOFF para a próxima etapa. Persista as atualizações antes de avançar.",
    "6. Continue para a etapa seguinte sem aguardar aprovação adicional. Não encerre enquanto houver etapa pendente ou artefato obrigatório não persistido.",
    "7. FR é informativo: objetivo, desenvolvimento, resultados e conclusão da missão. FOR é operacional: consolida ORs, problemas, soluções e aprendizados. Não misture essas finalidades.",
    "8. TR é a compreensão aprovada do pedido e não deve ser alterado pelo fluxo de execução. BP é o plano operacional e não deve ser modificado durante sua execução; atualize os demais artefatos pertinentes.",
    "9. Ao final, confira a conclusão de todas as etapas, os ORs, CHECKPOINT, HANDOFF, BP, FR e FOR. Produza o OR final e atualize FR/FOR para state PUBLISHED. Só emita execution_complete=true, com plan_step_ids e completed_step_ids completos, quando todos os documentos de controle e entregáveis exigidos estiverem persistidos e conferidos.",
    "10. Após cada etapa e no encerramento, emita um bloco SOFIA_MISSION_UPDATE com JSON válido, sem cercas Markdown, contendo os documentos criados/atualizados. Cada documento deve conter type (BLUEPRINT, FR, OR, FOR, CHECKPOINT ou HANDOFF), documentKey estável, title, state e content. Use OR-<stepId> e HANDOFF-<stepId> como documentKeys por etapa; use CHECKPOINT, BLUEPRINT, FR e FOR como chaves estáveis; para o HANDOFF inicial use HANDOFF-INITIAL. Nunca inclua TR ou ORIGINAL_REQUEST na lista de atualizações.",
    "11. Todo arquivo produzido como entregável (código, imagem, PDF, planilha, ZIP, diagrama ou outro binário) deve ser anexado à mensagem Manus correspondente, com nome e tipo corretos. Não considere suficiente apenas citar um caminho local ou dizer que o arquivo foi criado. O SCP captura os anexos automaticamente e verifica sua persistência; não omita anexos de entregáveis concluídos.",
    "Formato exato: <SOFIA_MISSION_UPDATE>{\"documents\":[{\"type\":\"CHECKPOINT\",\"documentKey\":\"CHECKPOINT\",\"title\":\"Checkpoint inicial — ...\",\"state\":\"PUBLISHED\",\"content\":\"...\"},{\"type\":\"HANDOFF\",\"documentKey\":\"HANDOFF-INITIAL\",\"title\":\"Handoff inicial — ...\",\"state\":\"PUBLISHED\",\"content\":\"...\"},{\"type\":\"BLUEPRINT\",\"documentKey\":\"BLUEPRINT\",\"title\":\"BP — ...\",\"state\":\"READY\",\"content\":\"...\"},{\"type\":\"FR\",\"documentKey\":\"FR\",\"title\":\"FR — ...\",\"state\":\"DRAFT\",\"content\":\"...\"},{\"type\":\"FOR\",\"documentKey\":\"FOR\",\"title\":\"FOR — ...\",\"state\":\"DRAFT\",\"content\":\"...\"}],\"current_step_id\":\"S01\",\"plan_step_ids\":[\"S01\"],\"completed_step_ids\":[],\"execution_complete\":false}</SOFIA_MISSION_UPDATE>",
  ].join("\n");

  const prompt = [
    `Missão Sofia #${task.id}: ${task.title}`,
    task.description ? `\nSolicitação e escopo:\n${task.description}` : "",
    "\nINVENTÁRIO DOCUMENTAL VIGENTE (fonte para conferência de versões):\n" + JSON.stringify(missionContext),
    "\nCHECKLIST DE INVENTÁRIO E CLASSIFICAÇÃO DA MISSÃO:\n" + JSON.stringify(missionInventoryCheck),
    "\n" + workflowInstructions,
    continuationContext ? `\nCheckpoint e histórico da execução anterior:\n${continuationContext}\nContinue do ponto registrado, sem repetir trabalho concluído.` : "",
    "\nAo concluir, deixe os artefatos atualizados e apresente uma síntese objetiva com resultado, evidências, limitações e próximos passos.",
  ].join("\n");

  const response = await manusRequest<ManusTaskResponse>(credentials.manusToken, "/task.create", {
    method: "POST",
    body: JSON.stringify({
      title: task.title,
      message: {
        content: [{ type: "text", text: prompt, visibility: "visible" }],
      },
      interactive_mode: false,
      agent_profile: "standard",
      share_visibility: "private",
    }),
  });

  const manusTaskId = response.task_id;
  if (!manusTaskId) throw new Error("A API Manus não retornou task_id.");

  await db.updateTaskExecution(task.id, {
    manusTaskId,
    manusStatus: "running",
  });

  return { manusTaskId, status: "running" as const };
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
  if (!task.agentId || !task.manusTaskId) throw new Error("A missão não possui execução Manus para retomar.");
  const credentials = await db.getManusCredentialsForAgent(task.agentId);
  if (!credentials?.manusToken) throw new Error("O agente não possui uma API key Manus configurada.");
  return manusRequest<ManusTaskResponse>(credentials.manusToken, "/task.sendMessage", {
    method: "POST",
    body: JSON.stringify({ task_id: task.manusTaskId, message: { content: [{ type: "text", text, visibility: "visible" }] } }),
  });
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

async function listManusMessages(
  task: NonNullable<LocalTask>,
  options: { limit?: number; allPages?: boolean } = {},
) {
  if (!task.agentId || !task.manusTaskId) return [];
  const credentials = await db.getManusCredentialsForAgent(task.agentId);
  if (!credentials?.manusToken) return [];

  const limit = Math.min(200, Math.max(1, options.limit ?? 20));
  const messages: ManusMessageEvent[] = [];
  const seenCursors = new Set<string>();
  let cursor: string | undefined;

  for (let page = 0; page < (options.allPages ? 100 : 1); page += 1) {
    const params = new URLSearchParams({ task_id: task.manusTaskId, order: "desc", limit: String(limit) });
    if (cursor) params.set("cursor", cursor);
    const response = await manusRequest<ManusMessagesResponse>(
      credentials.manusToken,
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
  if (!agent || agent.ownerId !== ownerId) {
    return { complete: false, persisted: 0, skipped: 0, errors: ["O agente responsável não pertence ao proprietário registrado da tarefa."] };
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
/** Sincronização sob demanda da conversa, usada quando o operador abre o Message Manager. */
export async function syncManusConversationForTask(task: NonNullable<LocalTask>) {
  if (!task.agentId || !task.manusTaskId) {
    return { persisted: 0, skipped: 0, received: 0 };
  }
  const events = await listManusMessages(task, { limit: 200, allPages: true });
  const result = await persistManusConversationMessages(task, events);
  await db.updateTaskExecution(task.id, {});
  return result;
}

export async function persistManusConversationMessages(
  task: NonNullable<LocalTask>,
  events: ManusMessageEvent[],
) {
  if (events.length === 0) return { persisted: 0, skipped: 0, received: 0 };
  if (!task.createdBy || !task.manusTaskId) {
    throw new Error("Tarefa Manus sem proprietário ou identificador externo.");
  }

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

    const created = await db.createManusConversationMessage({
      taskId: task.id,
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
  missionContentComplete: boolean;
};

const AGENT_WRITABLE_DOCUMENT_TYPES = new Set(["BLUEPRINT", "FR", "OR", "FOR", "CHECKPOINT", "HANDOFF"]);
const DOCUMENT_STATES = new Set(["DRAFT", "READY", "ACTIVE", "PUBLISHED"]);

async function persistMissionAgentUpdates(task: NonNullable<LocalTask>, messages: ManusMessageEvent[]): Promise<MissionAgentUpdateResult> {
  if (!task.agentId) return { updatedDocuments: 0, missionContentComplete: false };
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
  let completionCandidate: any = null;
  const orderedMessages = [...messages].reverse();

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
      if (!Array.isArray(payload.documents)) continue;

      for (const item of payload.documents) {
        const typeKey = typeof item?.type === "string" ? item.type.toUpperCase() : "";
        const documentKey = typeof item?.documentKey === "string" ? item.documentKey.trim() : "";
        const title = typeof item?.title === "string" && item.title.trim()
          ? item.title.trim().slice(0, 255)
          : `${typeKey} — ${task.title}`;
        let content = typeof item?.content === "string" ? item.content.trim() : "";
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

  const mirror = await mirrorMissionToGitHub(task.id);
  if (mirror.status !== "synced") {
    console.warn(
      `[Manus] Espelhamento GitHub pendente para a missão ${task.id}; os documentos já estão persistidos no Supabase e o espelho não bloqueia a execução:`,
      mirror.error ?? mirror.status,
    );
  }

  if (!completionCandidate || completionCandidate.execution_complete !== true) {
    return { updatedDocuments, missionContentComplete: false };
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
  const requiredArtifactsExist = ["BLUEPRINT", "FR", "FOR", "CHECKPOINT"].every((key) => documentKeys.has(key))
    && ["READY", "ACTIVE"].includes(latestByKey.get("BLUEPRINT")?.latestVersion?.state)
    && ["ACTIVE", "PUBLISHED"].includes(latestByKey.get("FR")?.latestVersion?.state)
    && ["ACTIVE", "PUBLISHED"].includes(latestByKey.get("FOR")?.latestVersion?.state);
  const missionContentComplete = allStepsComplete && requiredArtifactsExist;
  return {
    updatedDocuments,
    missionContentComplete,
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
  const results: Array<{ agentId: number; ok: boolean; creditsRemaining?: number; error?: string }> = [];

  for (const agent of agents) {
    try {
      const creditsRemaining = await syncAgentCredits(agent.id);
      results.push({ agentId: agent.id, ok: true, creditsRemaining });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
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

  if (task.manusStatus === "manual_resume_pending" && normalizedStatus === "running") {
    const progressStatusId = await db.getTaskStatusIdByName("PROGRESS");
    await db.updateTaskExecution(task.id, {
      manusStatus: "running",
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
        // Preserve the complete Manus conversation, not only the latest page.
        allPages: true,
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
      const artifactSyncEnabled = ["running", "manual_pause_pending", "manual_resume_pending", "artifact_sync_pending"].includes(task.manusStatus ?? "");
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
    missionContentComplete: false,
  };
  try {
    if (!messagesAvailable) throw new Error("Mensagens Manus não disponíveis para reconciliar os documentos da missão.");
    agentUpdate = await persistMissionAgentUpdates(task, messages);
    if (agentUpdate.updatedDocuments > 0) {
      console.log(`[Manus] ${agentUpdate.updatedDocuments} artefato(s) persistido(s) para a missão ${task.id}.`);
    }
  } catch (error) {
    console.warn(`[Manus] Não foi possível persistir os artefatos da missão ${task.id}:`, error instanceof Error ? error.message : error);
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
        // A Manus parou, mas o agente não confirmou que todas as etapas do BP terminaram.
        // Preserva o estado e não classifica a missão como DONE.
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

  await db.updateTaskExecution(task.id, {
    manusStatus: waitingForCredits ? "waiting_credit" : normalizedStatus,
    creditsUsed: typeof externalTask.credit_usage === "number" ? externalTask.credit_usage : undefined,
    completedAt: isDone || isFailed ? new Date() : waitingForCredits ? null : undefined,
  });
  if (doneStatusId || failStatusId || pausedStatusId) {
    await updateTaskStatusAndMirror(task.id, doneStatusId || failStatusId || pausedStatusId!);
  }

  return { taskId: task.id, manusStatus: waitingForCredits ? "waiting_credit" : normalizedStatus, creditsUsed: externalTask.credit_usage ?? null };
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

export async function syncRunningManusTasks() {
  const tasks = (await db.getAllTasksGlobal()).filter((task) =>
    task.manusTaskId
    && task.manusStatus !== "stopped"
    && task.manusStatus !== "error"
    && task.manusStatus !== "waiting_credit"
    && task.manusStatus !== "execution_interrupted"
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
