import { createHash } from "node:crypto";
import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, protectedProcedure, adminProcedure, systemProcedure, router } from "./_core/trpc";
import { z } from "zod";
import * as db from "./db";
import { SofiaOrchestrator } from "./sofiaOrchestrator";
import { TRPCError } from "@trpc/server";
import { getConsolidatedTaskReport, listTaskArtifacts, uploadConsolidatedTaskReport } from "./controlPanelStorage";
import { resumeManusTask, sendManusMessage, sendManusMessageAndWait, stopManusTask, syncAgentCredits, syncManusConversationForTask } from "./manusExecutionService";
import { mirrorMissionToGitHub, mirrorTaskToGitHub } from "./githubMissionMirror";
import { invokeLLM } from "./_core/llm";
import { buildSofiaConversation, buildSofiaGeneralConversation, extractTextContent, normalizeOperatorMessage, OPERATOR_MESSAGE_MAX_LENGTH, SOFIA_MESSAGE_TOOLS, SOFIA_GENERAL_MESSAGE_TOOLS } from "./messageService";
import { validateActionPlan, ActionPlanSchema } from "./actionPlan";
import { evaluateExecutionGate } from "./executionGovernance";
import { refreshActionUnitDependencyEvidence } from "./actionUnitGateEvidence";
import { generateAndPersistMissionActionPlan } from "./actionPlanService";
import { transcribeAudioBuffer } from "./_core/voiceTranscription";

async function generateInitialMissionTR(title: string, description?: string | null, origin: "human" | "system" = "human"): Promise<string> {
  const response = await invokeLLM({
    messages: [
      { role: "system", content: [
        "Você é SOFIA, responsável por compreender missões.",
        "Produza um TR inicial em português cuja extensão seja proporcional à complexidade, ao risco e às dependências reais da solicitação.",
        "Para pedidos simples, atômicos e de baixo risco (por exemplo, uma consulta factual), use somente 1 a 3 frases: objetivo entendido, ação direta a executar e resultado esperado. Não crie seções formais.",
        "Nesses pedidos simples, não produza hipóteses, gap analysis, listas de desconhecidos, critérios artificiais, próximos passos, perguntas ou opções de formato que não sejam indispensáveis para executar.",
        "Não transforme detalhes triviais em bloqueios. Adote a interpretação contextual mais provável quando ela for segura e deixe explícita apenas se isso evitar ambiguidade material.",
        "Para missões complexas, use somente as seções e o nível de detalhe necessários para definir objetivo, escopo, restrições, dependências e critérios verificáveis.",
        "O TR é uma compreensão inicial, não um relatório de execução: não declare trabalho realizado.",
        "Não invente motivação, decisões, fatos, resultados, prazos, recursos ou critérios ausentes. Preserve a solicitação original sem ampliá-la.",
        "Quando uma informação ausente impedir materialmente a execução segura, registre apenas essa lacuna específica; caso contrário, não peça esclarecimentos.",
        origin === "system"
          ? "Identifique a origem sistêmica. O TR será validado automaticamente pelo fluxo de criação sistêmica; não afirme aprovação humana."
          : "Identifique a origem humana e informe que a validação humana ainda não ocorreu."
      ].join("\n") },
      { role: "user", content: "Origem da missão: " + origin + "\nTítulo da missão: " + title + "\n\nDescrição original:\n" + (description?.trim() || "Não foi fornecida descrição adicional.") }
    ],
    maxTokens: 5000,
  });
  const content = extractTextContent(response.choices?.[0]?.message?.content);
  if (!content.trim()) throw new Error("A SOFIA não retornou conteúdo para o TR inicial.");
  return content.trim();
}


async function createMissionFromGeneralMessage(input: {
  content: string;
  operator: { id: number; name?: string | null; email?: string | null };
}) {
  const lines = input.content.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const firstLine = lines[0] ?? input.content.trim();
  const strippedFirstLine = firstLine.replace(/^(?:criar\s+miss[aã]o|t[ií]tulo|miss[aã]o)\s*[:\-]\s*/i, "").trim();
  const titleCandidate = strippedFirstLine && !/^(?:criar\s+miss[aã]o|nova\s+miss[aã]o)$/i.test(strippedFirstLine)
    ? strippedFirstLine
    : (lines[1] ?? input.content.trim().split(/[.!?]\s/)[0]);
  const title = (titleCandidate || "Nova missão").slice(0, 255);
  const description = input.content.trim();

  const documentTypes = await db.getMissionDocumentTypes();
  const activeTypeKeys = new Set(documentTypes.map((documentType) => documentType.typeKey));
  const missingRequiredTypes = ["ORIGINAL_REQUEST", "TR", "BLUEPRINT", "FR", "CHECKPOINT", "HANDOFF"].filter((typeKey) => !activeTypeKeys.has(typeKey));
  if (missingRequiredTypes.length > 0) {
    throw new Error("Tipos documentais obrigatórios inativos ou ausentes: " + missingRequiredTypes.join(", "));
  }

  const pausedStatusId = await db.getTaskStatusIdByName("PAUSED");
  const lookups = await db.getLookups();
  const defaultPriority = lookups.priorities.find((priority) => priority.name.toLowerCase() === "baixa")
    ?? [...lookups.priorities].sort((a, b) => a.level - b.level)[0];
  if (!defaultPriority) throw new Error("Nenhuma prioridade está configurada para a nova missão.");

  let trGenerationError: string | null = null;
  let trContent: string;
  let trState = "AWAITING_HUMAN_VALIDATION";
  try {
    trContent = await generateInitialMissionTR(title, description);
  } catch (error) {
    trGenerationError = error instanceof Error ? error.message : "Falha ao gerar o TR inicial.";
    trState = "DRAFT";
    trContent = [
      "# TR inicial — " + title, "",
      "**Estado:** DRAFT — geração cognitiva pendente; validação indisponível.",
      "**Origem:** solicitação humana registrada no documento Solicitação original.", "",
      "## Informações disponíveis",
      "- Título declarado: " + title,
      "- Descrição declarada: " + description, "",
      "## Limite de conhecimento",
      "A interpretação da SOFIA não foi concluída. Nenhuma motivação, decisão, escopo adicional ou resultado foi presumido."
    ].join("\n");
  }

  const originalContent = [
    "# Solicitação original — " + title, "",
    "**Origem:** operador humano (usuário #" + input.operator.id + ")",
    "**Registrada em:** " + new Date().toISOString(), "",
    "## Descrição original", description
  ].join("\n");

  let created: Awaited<ReturnType<typeof db.createMissionWithInitialDocuments>>;
  try {
    created = await db.createMissionWithInitialDocuments({
      task: {
        createdBy: input.operator.id,
        title,
        description,
        statusId: pausedStatusId,
        priorityId: defaultPriority.id,
        manusStatus: "awaiting_tr_validation",
      },
      originalRequest: {
        content: originalContent,
        state: "PUBLISHED",
        authorType: "HUMAN",
        authorUserId: input.operator.id,
        provenance: { origin: "HUMAN", source: "messages.createGeneral", originalMessageType: "CreateTask" },
        changeSummary: "Solicitação original preservada a partir da conversa geral",
      },
      tr: {
        content: trContent,
        state: trState,
        authorType: "SOFIA",
        provenance: { origin: "HUMAN", source: "messages.createGeneral", originalMessageType: "CreateTask" },
        changeSummary: "Primeira compreensão da missão pela SOFIA; aguardando validação humana",
        publishedAt: trState === "AWAITING_HUMAN_VALIDATION" ? new Date() : null,
      },
    });
  } catch (error) {
    console.error("[Messages] Atomic mission/document creation failed:", error);
    throw new Error("A missão e seus documentos iniciais não puderam ser persistidos. Nenhuma missão parcial foi criada.");
  }

  try {
    const mirror = await mirrorTaskToGitHub({
      ...created,
      createdBy: input.operator.id,
      creatorType: "user",
      creatorName: input.operator.name ?? null,
      creatorEmail: input.operator.email ?? null,
    });
    await db.updateTaskGitHubSync(created.id, {
      missionKey: mirror.missionKey,
      githubPath: mirror.path,
      githubSha: mirror.sha,
      githubSyncStatus: mirror.status,
      githubSyncError: mirror.error ?? null,
    });
    return {
      ...created,
      missionKey: mirror.missionKey,
      githubPath: mirror.path,
      githubSyncStatus: mirror.status,
      trState,
      trGenerationError,
      priorityName: defaultPriority.name,
    };
  } catch (error) {
    console.error("[Messages] Mission created but GitHub mirror failed:", error);
    return {
      ...created,
      trState,
      trGenerationError,
      githubSyncStatus: "pending",
      githubSyncError: error instanceof Error ? error.message : "Falha na sincronização com GitHub.",
      priorityName: defaultPriority.name,
    };
  }
}

async function generateLegacyMissionTR(input: {
  title: string;
  description: string | null;
  status: string;
  createdAt: Date | string;
  updatedAt: Date | string;
  completedAt: Date | string | null;
  hasExternalExecution: boolean;
}): Promise<string> {
  const response = await invokeLLM({
    messages: [
      { role: "system", content: [
        "Você é SOFIA e está reconstruindo o TR de uma missão legada que foi criada antes do catálogo documental.",
        "Identifique explicitamente o documento como RECONSTRUÇÃO HISTÓRICA, não como registro contemporâneo original.",
        "Use somente os campos e fatos fornecidos. Não invente motivação, decisões, etapas, resultados, evidências, prazos ou aprovações.",
        "Se a motivação original não estiver registrada na descrição, escreva: 'A motivação original não foi localizada nos registros disponíveis para esta reconstrução.'",
        "Separe: solicitação preservada; fatos verificáveis nos campos da tarefa; interpretação atual da SOFIA; hipóteses; lacunas; estado técnico atual.",
        "O status técnico não comprova entregas. Não descreva resultados como realizados sem evidência explícita.",
        "Não afirme que houve validação humana do TR. Aponte que esta reconstrução precisa ser revisada pelo operador quando a missão ainda não tiver execução externa.",
        "Escreva em português, com títulos claros e concisão operacional."
      ].join("\n") },
      { role: "user", content: "Dados persistidos da missão legada:\n" + JSON.stringify(input, null, 2) }
    ],
    maxTokens: 5000,
  });
  const generated = extractTextContent(response.choices?.[0]?.message?.content);
  if (!generated.trim()) throw new Error("A SOFIA não retornou conteúdo para a reconstrução do TR.");
  return [
    "# TR — Reconstrução histórica — " + input.title,
    "",
    "**Natureza do documento:** reconstrução posterior a partir dos registros disponíveis; não é um registro original contemporâneo.",
    "",
    generated.trim(),
  ].join("\n");
}

async function createSystemMission(input: {
  title: string;
  description?: string;
  systemUserId: number;
  missionClass?: "GOVERNANCE" | "OPERATIONAL" | "RESEARCH" | "PRODUCT" | "INFRASTRUCTURE" | "OTHER";
}) {
  let activeDocumentTypes: Awaited<ReturnType<typeof db.getMissionDocumentTypes>>;
  try {
    activeDocumentTypes = await db.getMissionDocumentTypes();
  } catch (error) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "O catálogo documental da missão não está disponível. A criação sistêmica foi bloqueada.",
      cause: error,
    });
  }

  const activeTypeKeys = new Set(activeDocumentTypes.map((documentType) => documentType.typeKey));
  const requiredTypeKeys = ["ORIGINAL_REQUEST", "TR", "BLUEPRINT", "FR", "CHECKPOINT", "HANDOFF"];
  const missingTypeKeys = requiredTypeKeys.filter((typeKey) => !activeTypeKeys.has(typeKey));
  if (missingTypeKeys.length > 0) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "Tipos documentais obrigatórios inativos ou ausentes: " + missingTypeKeys.join(", "),
    });
  }

  const lookups = await db.getLookups();
  const defaultPriority = lookups.priorities.find((priority) => priority.name.toLowerCase() === "baixa")
    ?? [...lookups.priorities].sort((a, b) => a.level - b.level)[0];
  if (!defaultPriority) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Nenhuma prioridade está configurada para a missão." });
  }

  const pausedStatusId = await db.getTaskStatusIdByName("PAUSED");
  let trContent: string;
  try {
    trContent = await generateInitialMissionTR(input.title, input.description, "system");
  } catch (error) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "A SOFIA não conseguiu gerar o TR inicial. Nenhuma missão sistêmica foi criada.",
      cause: error,
    });
  }

  const originalContent = [
    "# Solicitação sistêmica — " + input.title,
    "",
    "**Origem:** SOFIA (missão sistêmica criada pela própria plataforma).",
    "**Identidade solicitante:** SOFIA_SYSTEM (usuário técnico interno #" + input.systemUserId + ").",
    "**Registrada em:** " + new Date().toISOString(),
    "",
    "## Descrição original",
    input.description?.trim() || "Nenhuma descrição adicional foi fornecida.",
  ].join("\n");

  let created: Awaited<ReturnType<typeof db.createMissionWithInitialDocuments>>;
  try {
    created = await db.createMissionWithInitialDocuments({
      task: {
        createdBy: input.systemUserId,
        creatorType: "system",
        missionClass: input.missionClass ?? "OPERATIONAL",
        title: input.title,
        description: input.description,
        statusId: pausedStatusId,
        priorityId: defaultPriority.id,
        manusStatus: "waiting_for_github_sync",
      },
      originalRequest: {
        content: originalContent,
        state: "PUBLISHED",
        authorType: "SOFIA",
        provenance: { origin: "SOFIA", source: "tasks.createSystem", requestedBySystemIdentity: "SOFIA_SYSTEM", systemUserId: input.systemUserId },
        changeSummary: "Solicitação sistêmica original preservada como snapshot imutável",
        publishedAt: new Date(),
      },
      tr: {
        content: trContent,
        state: "VALIDATED",
        authorType: "SOFIA",
        provenance: { origin: "SOFIA", source: "tasks.createSystem", automaticApproval: true },
        changeSummary: "TR validado automaticamente pelo fluxo de criação de missão sistêmica",
        publishedAt: new Date(),
      },
    });
  } catch (error) {
    console.error("[Tasks] Atomic system mission/document creation failed:", error);
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "A missão sistêmica e seus documentos iniciais não puderam ser persistidos. Nenhuma missão parcial foi criada.",
      cause: error,
    });
  }

  let mirror: Awaited<ReturnType<typeof mirrorMissionToGitHub>> | null = null;
  let mirrorError: string | null = null;
  try {
    mirror = await mirrorMissionToGitHub(created.id);
  } catch (error) {
    mirrorError = error instanceof Error ? error.message : "Falha desconhecida ao espelhar a missão no GitHub.";
    console.error("[Tasks] System mission created but GitHub mirror failed:", error);
  }

  let dispatchStatus: "dispatch_pending" | "waiting_for_github_sync" = "waiting_for_github_sync";
  try {
    // The STAGED transition invokes the database's native dispatch trigger.
    // GitHub is an audit mirror and must not become an execution-authorization gate.
    const persistedTask = await db.getTaskById(created.id);
    if (persistedTask?.manusStatus === "dispatch_pending") {
      dispatchStatus = "dispatch_pending";
    } else if (mirror?.status === "synced") {
      await db.updateTaskExecution(created.id, { manusStatus: "dispatch_pending" });
      dispatchStatus = "dispatch_pending";
    }
  } catch (error) {
    console.error("[Tasks] System mission was created but dispatch state could not be confirmed:", error);
  }

  return {
    ...created,
    missionKey: mirror?.missionKey ?? created.missionKey,
    githubPath: mirror?.path ?? created.githubPath,
    githubSha: mirror?.sha ?? created.githubSha,
    githubSyncStatus: mirror?.status ?? "failed",
    githubSyncError: mirror?.error ?? mirrorError,
    trState: "VALIDATED",
    priorityName: defaultPriority.name,
    dispatchStatus,
    dispatchNote: dispatchStatus === "dispatch_pending"
      ? "Missão STAGED. O heartbeat do SCP fará o despacho automático após verificar governança, agente elegível e créditos."
      : "Missão STAGED, mas o despacho aguarda a sincronização confirmada dos registros no GitHub.",
  };
}


/**
 * One-shot, server-startup bootstrap for the explicitly enabled system audit mission.
 * The database lookup makes the operation safe across restarts after the mission commits.
 */
export async function runSofiaSystemMissionBootstrap() {
  const title = "Auditoria Geral do Histórico Operacional";
  const systemUser = await db.getOrCreateSofiaSystemUser();
  const existingTasks = await db.getAllTasks(systemUser.id, false);
  const existing = existingTasks.find((task) => task.creatorType === "system" && task.title === title);
  if (existing) {
    return { alreadyExists: true, id: existing.id, missionKey: existing.missionKey };
  }

  const description = [
    "Auditoria sistêmica, somente leitura, do histórico operacional da plataforma SOFIA.",
    "",
    "ESCOPO:",
    "1. Inventariar as tarefas existentes e seus estados atuais.",
    "2. Examinar o histórico de processamento, transições de estado, atribuições, despachos e tentativas registradas.",
    "3. Verificar documentos obrigatórios, versões, autoria, proveniência e vínculos entre missão, documentos e artefatos.",
    "4. Verificar a integridade dos artefatos gerados, referências, espelhamento no GitHub e consistência entre banco e armazenamento.",
    "5. Identificar lacunas, duplicidades, órfãos, divergências e demais inconsistências comprováveis.",
    "",
    "RESTRIÇÕES OBRIGATÓRIAS:",
    "- A missão é estritamente de leitura e auditoria.",
    "- Não alterar, excluir, reprocessar, reabrir, pausar, cancelar ou despachar tarefas antigas.",
    "- Não modificar nem apagar arquivos, documentos, registros ou artefatos preexistentes.",
    "- Não corrigir inconsistências durante esta missão; apenas documentá-las e recomendar ações separadamente.",
    "- Não declarar como auditado qualquer dado ao qual não tenha tido acesso; registrar explicitamente limitações e lacunas de cobertura.",
    "",
    "ENTREGÁVEIS:",
    "- Relatório consolidado com metodologia, data de referência, escopo efetivamente coberto e limitações.",
    "- Inventário e contagens por estado, histórico de processamento, integridade documental, vínculos e armazenamento.",
    "- Lista de inconsistências identificadas, cada uma com evidência, impacto e prioridade.",
    "- Recomendações de correção separadas por prioridade, sem executá-las.",
    "",
    "PERSISTÊNCIA:",
    "Salvar todos os artefatos produzidos pela execução na raiz do diretório desta missão e persistir os resultados permanentes na BCE. O subdiretório artifacts/ permanece reservado exclusivamente a materiais extraídos de fontes externas.",
    "",
    "A missão pode consultar os registros históricos necessários, mas não deve executar ações corretivas.",
  ].join("\n");

  const result = await createSystemMission({
    title,
    description,
    systemUserId: systemUser.id,
    missionClass: "GOVERNANCE",
  });
  return { alreadyExists: false, ...result };
}

export const appRouter = router({
  system: systemRouter,
  voice: router({
    transcribe: protectedProcedure
      .input(z.object({
        audioBase64: z.string().min(1).max(24 * 1024 * 1024),
        mimeType: z.string().min(1).max(100).default("audio/webm"),
        language: z.string().min(2).max(10).default("pt"),
      }))
      .mutation(async ({ input }) => {
        const audioBuffer = Buffer.from(input.audioBase64, "base64");
        if (!audioBuffer.length) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "A gravação de voz está vazia." });
        }
        const result = await transcribeAudioBuffer(audioBuffer, input.mimeType, input.language);
        if ("error" in result) {
          throw new TRPCError({ code: "BAD_GATEWAY", message: result.error, cause: result });
        }
        return { text: result.text, language: result.language, duration: result.duration };
      }),
  }),
  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return {
        success: true,
      } as const;
    }),
  }),

  // ============================================
  // AGENTS ROUTER
  // ============================================
  agents: router({
    list: protectedProcedure.query(async ({ ctx }) => {
      return db.getAgentsByOwnerId(ctx.user.id, ctx.user.role === "admin");
    }),

    create: protectedProcedure
      .input(z.object({
        name: z.string().min(1),
        description: z.string().optional(),
        version: z.string().optional(),
        manusAccount: z.string().optional(),
        manusPassword: z.string().optional(),
        manusToken: z.string().optional(),
      }))
      .mutation(async ({ input, ctx }) => {
        return db.createAgent({
          ownerId: ctx.user.id,
          name: input.name,
          description: input.description,
          version: input.version,
          manusAccount: input.manusAccount,
          manusPassword: input.manusPassword,
          manusToken: input.manusToken,
        });
      }),

    getById: protectedProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ input, ctx }) => {
        return db.getAgentByIdForOwner(input.id, ctx.user.id, ctx.user.role === "admin");
      }),

    validateManusConnection: protectedProcedure
      .input(z.object({ id: z.number().int().positive() }))
      .mutation(async ({ input, ctx }) => {
        let credentials: Awaited<ReturnType<typeof db.getManusCredentialsForAgentForOwner>>;
        try {
          credentials = await db.getManusCredentialsForAgentForOwner(input.id, ctx.user.id, ctx.user.role === "admin");
        } catch (error) {
          console.error("[Manus] Credential retrieval failed:", error instanceof Error ? error.message : "unknown error");
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "Não foi possível recuperar a credencial armazenada. Verifique CREDENTIAL_ENCRYPTION_KEY.",
          });
        }

        if (!credentials) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Agente não encontrado." });
        }
        if (!credentials.manusToken) {
          return {
            ok: false,
            authenticated: false,
            identityMatches: null,
            error: "missing_credential",
            message: "Este agente não possui API key Manus armazenada.",
          };
        }

        let response: Response;
        try {
          response = await fetch("https://api.manus.ai/v2/user.me", {
            method: "GET",
            headers: { "x-manus-api-key": credentials.manusToken },
            signal: AbortSignal.timeout(15000),
          });
        } catch {
          throw new TRPCError({
            code: "BAD_GATEWAY",
            message: "Não foi possível conectar à API da Manus.",
          });
        }

        if (response.status === 401 || response.status === 403) {
          return {
            ok: false,
            authenticated: false,
            identityMatches: null,
            httpStatus: response.status,
            error: "authentication_failed",
            message: "A Manus rejeitou a API key armazenada.",
          };
        }

        if (!response.ok) {
          return {
            ok: false,
            authenticated: false,
            identityMatches: null,
            httpStatus: response.status,
            error: "manus_api_error",
            message: `A API Manus retornou HTTP ${response.status}.`,
          };
        }

        let identity: { ok?: boolean; email?: string; name?: string; user_id?: string };
        try {
          identity = await response.json() as typeof identity;
        } catch {
          throw new TRPCError({
            code: "BAD_GATEWAY",
            message: "A resposta da API Manus não contém JSON válido.",
          });
        }

        if (identity.ok !== true) {
          return {
            ok: false,
            authenticated: false,
            identityMatches: null,
            error: "unexpected_manus_response",
            message: "A Manus não confirmou a autenticação.",
          };
        }

        const expectedEmail = credentials.manusAccount?.trim().toLowerCase();
        const actualEmail = identity.email?.trim().toLowerCase();
        const identityMatches = expectedEmail && actualEmail ? expectedEmail === actualEmail : null;

        return {
          ok: identityMatches !== false,
          authenticated: true,
          identityMatches,
          account: {
            email: identity.email ?? null,
            name: identity.name ?? null,
            userId: identity.user_id ?? null,
          },
          expectedAccount: credentials.manusAccount ?? null,
          message: identityMatches === false
            ? "A API key é válida, mas pertence a uma conta diferente da cadastrada no agente."
            : identityMatches === true
              ? "API key válida e conta correspondente ao agente."
              : "API key válida; não foi possível comparar o e-mail da conta.",
        };
      }),

    refreshCredits: protectedProcedure
      .input(z.object({ id: z.number().int().positive() }))
      .mutation(async ({ input, ctx }) => {
        const agent = await db.getAgentByIdForOwner(input.id, ctx.user.id, ctx.user.role === "admin");
        if (!agent && ctx.user.role !== "admin") {
          throw new TRPCError({ code: "NOT_FOUND", message: "Agente não encontrado." });
        }
        try {
          const creditsRemaining = await syncAgentCredits(input.id);
          return { ok: true, creditsRemaining };
        } catch (error) {
          throw new TRPCError({
            code: "BAD_GATEWAY",
            message: error instanceof Error ? error.message : "Não foi possível atualizar os créditos.",
            cause: error,
          });
        }
      }),

    refreshAllCredits: protectedProcedure.mutation(async ({ ctx }) => {
      const agents = await db.getAgentsByOwnerId(ctx.user.id, ctx.user.role === "admin");
      const configuredAgents = agents.filter((agent) => agent.hasCredential);

      const results = await Promise.all(configuredAgents.map(async (agent) => {
        try {
          const creditsRemaining = await syncAgentCredits(agent.id);
          return { agentId: agent.id, name: agent.name, ok: true as const, creditsRemaining };
        } catch (error) {
          return {
            agentId: agent.id,
            name: agent.name,
            ok: false as const,
            error: error instanceof Error ? error.message : "Falha ao consultar saldo Manus.",
          };
        }
      }));

      return {
        total: configuredAgents.length,
        updated: results.filter((result) => result.ok).length,
        failed: results.filter((result) => !result.ok).length,
        results,
      };
    }),

    updateStatus: protectedProcedure
      .input(z.object({
        id: z.number(),
        status: z.enum(["online", "offline", "idle", "paused"]),
      }))
      .mutation(async ({ input, ctx }) => {
        const agent = await db.getAgentByIdForOwner(input.id, ctx.user.id, ctx.user.role === "admin");
        if (!agent && ctx.user.role !== "admin") {
          throw new TRPCError({ code: "NOT_FOUND", message: "Agente não encontrado." });
        }
        return db.updateAgentStatus(input.id, input.status);
      }),

    heartbeat: publicProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input }) => {
        return db.updateAgentHeartbeat(input.id);
      }),

    update: adminProcedure
      .input(z.object({
        id: z.number(),
        name: z.string().min(1).optional(),
        description: z.string().optional(),
        version: z.string().optional(),
        manusAccount: z.string().optional(),
        manusPassword: z.string().optional(),
        manusToken: z.string().optional(),
      }))
      .mutation(async ({ input }) => {
        const { id, ...data } = input;
        return db.updateAgent(id, data);
      }),

    delete: adminProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input }) => {
        return db.deleteAgent(input.id);
      }),
  }),

  // ============================================
  // TASKS ROUTER
  // ============================================
  tasks: router({
    documents: router({
      list: protectedProcedure.input(z.object({ taskId: z.number().int().positive() })).query(async ({ input, ctx }) => {
        const task = await db.getTaskById(input.taskId);
        if (!task || (task.createdBy !== ctx.user.id && task.ownerUserId !== ctx.user.id && ctx.user.role !== "admin")) throw new TRPCError({ code: "NOT_FOUND", message: "Missão não encontrada ou sem permissão de acesso." });
        const missionRootId = await db.getMissionRootTaskId(input.taskId);
        if (missionRootId == null) throw new TRPCError({ code: "NOT_FOUND", message: "Missão principal não encontrada." });
        return db.getMissionDocumentsForTask(missionRootId, ctx.user.id, ctx.user.role === "admin");
      }),
      initializeLegacyTR: protectedProcedure.input(z.object({ taskId: z.number().int().positive() }))
        .mutation(async ({ input, ctx }) => {
          const requestedTask = await db.getTaskById(input.taskId);
          if (!requestedTask || (requestedTask.createdBy !== ctx.user.id && ctx.user.role !== "admin")) {
            throw new TRPCError({ code: "NOT_FOUND", message: "Missão não encontrada ou sem permissão de acesso." });
          }
          const missionRootId = await db.getMissionRootTaskId(input.taskId);
          if (missionRootId == null || missionRootId !== input.taskId) {
            throw new TRPCError({ code: "PRECONDITION_FAILED", message: "A reconstrução documental deve ser iniciada na missão principal, não em uma tarefa-filha." });
          }
          const mission = await db.getTaskById(missionRootId);
          if (!mission) throw new TRPCError({ code: "NOT_FOUND", message: "Missão principal não encontrada." });
          const canViewAll = ctx.user.role === "admin";
          const documents = await db.getMissionDocumentsForTask(missionRootId, ctx.user.id, canViewAll);
          const existingTR = documents.find((document) => document.typeKey === "TR" && document.documentKey === "TR");
          if (existingTR) return { documentId: existingTR.id, alreadyExists: true, state: existingTR.latestVersion?.state ?? null };

          const authorType = mission.creatorType === "system" ? "SOFIA" as const : "HUMAN" as const;
          if (!documents.some((document) => document.typeKey === "ORIGINAL_REQUEST" && document.documentKey === "ORIGINAL_REQUEST")) {
            const originalContent = [
              "# Solicitação preservada — " + mission.title,
              "",
              "**Natureza:** snapshot reconstruído dos campos históricos ainda disponíveis; não substitui uma solicitação original arquivada.",
              "**Motivação original:** não localizada fora dos campos abaixo.",
              "",
              "## Campos preservados",
              "- Título: " + mission.title,
              "- Descrição: " + (mission.description?.trim() || "Não informada."),
              "- Criada em: " + String(mission.createdAt),
              "- Criador registrado: " + (mission.creatorType === "system" ? "SOFIA" : "operador humano"),
            ].join("\n");
            await db.createMissionDocumentWithVersion({
              taskId: missionRootId,
              ownerId: ctx.user.id,
              canViewAll,
              typeKey: "ORIGINAL_REQUEST",
              documentKey: "ORIGINAL_REQUEST",
              title: "Solicitação preservada — " + mission.title,
              version: {
                content: originalContent,
                state: "PUBLISHED",
                authorType,
                authorUserId: authorType === "HUMAN" ? mission.createdBy : null,
                authorAgentId: null,
                provenance: { origin: "LEGACY_BACKFILL", source: "persisted_task_fields", reconstruction: true },
                changeSummary: "Snapshot posterior dos campos históricos disponíveis; motivação original não presumida.",
                publishedAt: new Date(),
              },
            });
          }

          const statusName = (await db.getTaskStatusNameById(mission.statusId))?.toUpperCase() ?? "UNKNOWN";
          const trContent = await generateLegacyMissionTR({
            title: mission.title,
            description: mission.description ?? null,
            status: statusName,
            createdAt: mission.createdAt,
            updatedAt: mission.updatedAt,
            completedAt: mission.completedAt ?? null,
            hasExternalExecution: Boolean(mission.manusTaskId),
          });
          const trState = mission.manusTaskId
            ? statusName === "DONE" ? "CLOSED" : "ACTIVE"
            : statusName === "DONE" ? "CLOSED"
              : statusName === "PROGRESS" ? "ACTIVE"
                : ["PAUSED", "STAGED"].includes(statusName) ? "AWAITING_HUMAN_VALIDATION" : "DRAFT";
          const created = await db.createMissionDocumentWithVersion({
            taskId: missionRootId,
            ownerId: ctx.user.id,
            canViewAll,
            typeKey: "TR",
            documentKey: "TR",
            title: "TR — " + mission.title,
            version: {
              content: trContent,
              state: trState,
              authorType: "SOFIA",
              provenance: {
                origin: "LEGACY_BACKFILL",
                source: "persisted_task_fields",
                reconstruction: true,
                statusAtReconstruction: statusName,
                externalExecutionExists: Boolean(mission.manusTaskId),
              },
              changeSummary: "Reconstrução histórica do TR a partir dos campos persistidos; sem presumir motivação ou resultados.",
              publishedAt: new Date(),
            },
          });
          return { documentId: created.document.id, alreadyExists: false, state: trState };
        }),
      getVersion: protectedProcedure.input(z.object({ taskId: z.number().int().positive(), documentId: z.number().int().positive(), version: z.number().int().positive() }))
        .query(async ({ input, ctx }) => {
          const task = await db.getTaskById(input.taskId);
          if (!task || (task.createdBy !== ctx.user.id && task.ownerUserId !== ctx.user.id && ctx.user.role !== "admin")) throw new TRPCError({ code: "NOT_FOUND", message: "Missão não encontrada ou sem permissão de acesso." });
          const missionRootId = await db.getMissionRootTaskId(input.taskId);
          if (missionRootId == null) throw new TRPCError({ code: "NOT_FOUND", message: "Missão principal não encontrada." });
          const result = await db.getMissionDocumentVersionForTask(missionRootId, input.documentId, input.version, ctx.user.id, ctx.user.role === "admin");
          if (!result) throw new TRPCError({ code: "NOT_FOUND", message: "Versão documental não encontrada." });
          return result;
        }),
      history: protectedProcedure.input(z.object({ taskId: z.number().int().positive(), documentId: z.number().int().positive() }))
        .query(async ({ input, ctx }) => {
          const task = await db.getTaskById(input.taskId);
          if (!task || (task.createdBy !== ctx.user.id && task.ownerUserId !== ctx.user.id && ctx.user.role !== "admin")) throw new TRPCError({ code: "NOT_FOUND", message: "Missão não encontrada ou sem permissão de acesso." });
          const missionRootId = await db.getMissionRootTaskId(input.taskId);
          if (missionRootId == null) throw new TRPCError({ code: "NOT_FOUND", message: "Missão principal não encontrada." });
          return db.listMissionDocumentVersionsForTask(missionRootId, input.documentId, ctx.user.id, ctx.user.role === "admin");
        }),
      listActionPlanUnits: protectedProcedure
        .input(z.object({ taskId: z.number().int().positive() }))
        .query(async ({ input, ctx }) => {
          const requestedTask = await db.getTaskById(input.taskId);
          if (!requestedTask || requestedTask.createdBy !== ctx.user.id) {
            throw new TRPCError({ code: "NOT_FOUND", message: "Missão não encontrada ou sem permissão de acesso." });
          }
          const missionRootId = await db.getMissionRootTaskId(input.taskId);
          if (missionRootId == null) throw new TRPCError({ code: "NOT_FOUND", message: "Missão principal não encontrada." });
          return db.listMissionActionPlanUnits(missionRootId, ctx.user.id);
        }),
      registerActionPlanUnits: protectedProcedure
        .input(z.object({
          taskId: z.number().int().positive(),
          documentId: z.number().int().positive(),
          expectedVersion: z.number().int().positive(),
          expectedContentHash: z.string().regex(/^[a-f0-9]{64}$/),
        }))
        .mutation(async ({ input, ctx }) => {
          const requestedTask = await db.getTaskById(input.taskId);
          if (!requestedTask || requestedTask.createdBy !== ctx.user.id) {
            throw new TRPCError({ code: "NOT_FOUND", message: "Missão não encontrada ou sem permissão de acesso." });
          }
          const missionRootId = await db.getMissionRootTaskId(input.taskId);
          if (missionRootId == null) throw new TRPCError({ code: "NOT_FOUND", message: "Missão principal não encontrada." });
          try {
            return await db.registerMissionActionPlanUnits({
              missionTaskId: missionRootId,
              ownerId: ctx.user.id,
              documentId: input.documentId,
              expectedVersion: input.expectedVersion,
              expectedContentHash: input.expectedContentHash,
            });
          } catch (error) {
            throw new TRPCError({
              code: "PRECONDITION_FAILED",
              message: error instanceof Error ? error.message : "Não foi possível registrar as unidades do plano.",
              cause: error,
            });
          }
        }),
      materializeApprovedActionPlanUnits: protectedProcedure
        .input(z.object({ taskId: z.number().int().positive() }))
        .mutation(async ({ input, ctx }) => {
          const requestedTask = await db.getTaskById(input.taskId);
          if (!requestedTask || requestedTask.createdBy !== ctx.user.id) {
            throw new TRPCError({ code: "NOT_FOUND", message: "Missão não encontrada ou sem permissão de acesso." });
          }
          const missionRootId = await db.getMissionRootTaskId(input.taskId);
          if (missionRootId == null) throw new TRPCError({ code: "NOT_FOUND", message: "Missão principal não encontrada." });
          try {
            return await db.materializeApprovedMissionActionPlanUnits({
              missionTaskId: missionRootId,
              ownerId: ctx.user.id,
            });
          } catch (error) {
            throw new TRPCError({
              code: "PRECONDITION_FAILED",
              message: error instanceof Error ? error.message : "Não foi possível materializar as unidades aprovadas.",
              cause: error,
            });
          }
        }),
      evaluateActionPlanUnit: protectedProcedure
        .input(z.object({
          taskId: z.number().int().positive(),
          unitId: z.string().regex(/^T[0-9]{2}$/),
        }))
        .mutation(async ({ input, ctx }) => {
          const requestedTask = await db.getTaskById(input.taskId);
          if (!requestedTask || requestedTask.createdBy !== ctx.user.id) {
            throw new TRPCError({ code: "NOT_FOUND", message: "Missão não encontrada ou sem permissão de acesso." });
          }
          const missionRootId = await db.getMissionRootTaskId(input.taskId);
          if (missionRootId == null) throw new TRPCError({ code: "NOT_FOUND", message: "Missão principal não encontrada." });
          const mission = await db.getTaskById(missionRootId);
          if (!mission || mission.createdBy !== ctx.user.id) {
            throw new TRPCError({ code: "FORBIDDEN", message: "Somente o proprietário da missão pode avaliar a governança do plano." });
          }

          const documents = await db.getMissionDocumentsForTask(missionRootId, ctx.user.id, false);
          const actionPlanDocument = documents.find((document) =>
            document.typeKey === "ACTION_PLAN" && document.documentKey === "ACTION_PLAN"
          );
          if (!actionPlanDocument?.latestVersion) {
            throw new TRPCError({ code: "NOT_FOUND", message: "A missão ainda não possui plano de ação." });
          }

          const planVersionResult = await db.getMissionDocumentVersionForTask(
            missionRootId,
            actionPlanDocument.id,
            actionPlanDocument.latestVersion.version,
            ctx.user.id,
            false,
          );
          if (!planVersionResult) throw new TRPCError({ code: "NOT_FOUND", message: "Versão atual do plano não encontrada." });

          const actualPlanHash = createHash("sha256")
            .update(planVersionResult.version.content, "utf8")
            .digest("hex");
          if (!planVersionResult.version.contentHash
            || actualPlanHash !== planVersionResult.version.contentHash) {
            throw new TRPCError({ code: "PRECONDITION_FAILED", message: "A integridade SHA-256 da versão aprovada não confere; pré-avaliação bloqueada." });
          }

          let plan;
          try {
            plan = ActionPlanSchema.parse(JSON.parse(planVersionResult.version.content));
          } catch {
            throw new TRPCError({ code: "PRECONDITION_FAILED", message: "O conteúdo da versão atual do plano não corresponde ao contrato estruturado." });
          }
          const unit = plan.tasks.find((item) => item.id === input.unitId);
          if (!unit) throw new TRPCError({ code: "NOT_FOUND", message: "Unidade não encontrada na versão atual do plano." });

          const blueprintDocument = documents.find((document) =>
            document.typeKey === "BLUEPRINT" && document.documentKey === "BLUEPRINT"
          );
          let sourceVersionsCurrent = false;
          if (blueprintDocument?.latestVersion
            && blueprintDocument.latestVersion.id === planVersionResult.version.sourceDocumentVersionId
            && ["READY", "ACTIVE"].includes(blueprintDocument.latestVersion.state)) {
            const blueprintResult = await db.getMissionDocumentVersionForTask(
              missionRootId,
              blueprintDocument.id,
              blueprintDocument.latestVersion.version,
              ctx.user.id,
              false,
            );
            const trDocument = documents.find((document) =>
              document.typeKey === "TR" && document.documentKey === "TR"
            );
            if (blueprintResult && trDocument?.latestVersion
              && ["VALIDATED", "ACTIVE", "REORIENTED"].includes(trDocument.latestVersion.state)
              && blueprintResult.version.sourceDocumentVersionId === trDocument.latestVersion.id) {
              sourceVersionsCurrent = true;
            }
          }

          const registeredUnits = actionPlanDocument.latestVersion.state === "APPROVED"
            ? await db.listMissionActionPlanUnits(missionRootId, ctx.user.id)
            : [];
          const registeredUnit = registeredUnits.find((candidate) => candidate.unitId === unit.id);
          const dependencyEvidence = registeredUnit
            ? await refreshActionUnitDependencyEvidence({
              missionTaskId: missionRootId,
              ownerId: ctx.user.id,
              actionPlanDocumentId: actionPlanDocument.id,
              actionPlanVersionId: planVersionResult.version.id,
              actionPlanVersionNumber: planVersionResult.version.version,
              actionPlanContentHash: actualPlanHash,
              unitId: unit.id,
            })
            : {
              evidenceId: null,
              decision: unit.dependsOn.length === 0 ? "VERIFIED" as const : "BLOCKED" as const,
              dependencies: unit.dependsOn.map((dependencyId) => ({
                unitId: dependencyId,
                operationalTaskId: null,
                taskStatus: null,
                verified: false,
                reason: "action_unit_not_registered",
              })),
              unitAuthorized: false,
              idempotencyKey: null,
            };

          let firstEligibleAgentId: number | null = null;
          try {
            firstEligibleAgentId = await SofiaOrchestrator.getFirstEligibleAgentId(ctx.user.id);
          } catch (error) {
            console.warn("[ACTION_PLAN] Fila de elegibilidade indisponível durante a pré-avaliação:", error);
          }
          const permissionGranted = dependencyEvidence.unitAuthorized && sourceVersionsCurrent;
          const agentEligible = firstEligibleAgentId != null;
          const gate = evaluateExecutionGate({
            planApproved: actionPlanDocument.latestVersion.state === "APPROVED",
            sourceVersionsCurrent,
            dependenciesCompleted: dependencyEvidence.decision === "VERIFIED",
            riskClass: null,
            maximumAllowedRisk: null,
            estimatedCredits: unit.estimatedCredits,
            availableBudgetCredits: null,
            budgetEstimateVerified: false,
            permissionGranted,
            agentEligible,
            idempotencyKey: dependencyEvidence.idempotencyKey,
            executionAdapterAvailable: true,
          });

          return {
            missionId: missionRootId,
            actionPlanDocumentId: actionPlanDocument.id,
            actionPlanVersion: planVersionResult.version.version,
            actionPlanContentHash: planVersionResult.version.contentHash,
            unit: {
              id: unit.id,
              title: unit.title,
              proposedAgentId: unit.proposedAgentId,
              dependsOn: unit.dependsOn,
              estimatedCredits: unit.estimatedCredits,
            },
            gate,
            dependencyEvidence,
            limitations: [
              "A avaliação é somente leitura e não cria autorização nem execução.",
              "A autorização da unidade é herdada do TR validado e do Blueprint vigente.",
              "As dependências são verificadas por vínculos Txx persistidos com tarefas-filhas diretas em DONE.",
              "A elegibilidade consultada é apenas um snapshot; o despachante revalida a disponibilidade no momento da execução.",
              "A chave de idempotência é persistida por unidade e o adaptador Manus está disponível.",
              "A classificação de risco e o orçamento verificável por unidade permanecem adiados; por isso o preflight não libera dispatch.",
            ],
          };
        }),
      generateActionPlan: protectedProcedure
        .input(z.object({ taskId: z.number().int().positive() }))
        .mutation(async ({ input, ctx }) => {
          const requestedTask = await db.getTaskById(input.taskId);
          if (!requestedTask || (requestedTask.createdBy !== ctx.user.id && ctx.user.role !== "admin")) {
            throw new TRPCError({ code: "NOT_FOUND", message: "Missão não encontrada ou sem permissão de acesso." });
          }
          const missionRootId = await db.getMissionRootTaskId(input.taskId);
          if (missionRootId == null) {
            throw new TRPCError({ code: "NOT_FOUND", message: "Missão principal não encontrada." });
          }
          try {
            return await generateAndPersistMissionActionPlan({
              missionTaskId: missionRootId,
              ownerId: ctx.user.id,
            });
          } catch (error) {
            throw new TRPCError({
              code: "PRECONDITION_FAILED",
              message: error instanceof Error ? error.message : "Não foi possível gerar e materializar o ACTION_PLAN.",
              cause: error,
            });
          }
        }),
      reviseInitialTR: protectedProcedure.input(z.object({ taskId: z.number().int().positive(), content: z.string().trim().min(1).max(50000) }))
        .mutation(async ({ input, ctx }) => {
          const task = await db.getTaskById(input.taskId);
          if (!task || task.createdBy !== ctx.user.id) throw new TRPCError({ code: "NOT_FOUND", message: "Somente o operador que criou a missão pode corrigir ou validar seu TR." });
          if (task.parentTaskId != null) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "O TR pertence à missão principal; tarefas-filhas não podem alterá-lo." });
          if (task.manusTaskId) {
            throw new TRPCError({ code: "PRECONDITION_FAILED", message: "A revisão do TR só é permitida antes da primeira execução externa." });
          }
          const docs = await db.getMissionDocumentsForTask(input.taskId, ctx.user.id, false);
          const tr = docs.find((document) => document.typeKey === "TR" && document.documentKey === "TR");
          const currentStatusName = (await db.getTaskStatusNameById(task.statusId))?.toUpperCase();
          const canReorientBeforeExecution = tr?.latestVersion?.state === "VALIDATED"
            && ["PAUSED", "STAGED"].includes(currentStatusName ?? "")
            && !task.manusTaskId;
          if (!tr?.latestVersion || (!["DRAFT", "AWAITING_HUMAN_VALIDATION"].includes(tr.latestVersion.state) && !canReorientBeforeExecution)) {
            throw new TRPCError({ code: "PRECONDITION_FAILED", message: "O TR só pode ser corrigido antes da primeira execução; após validação, a reorientação exige missão ainda PAUSED e sem execução externa." });
          }
          try {
            return await db.reorientMissionTRBeforeExecution({
              taskId: input.taskId,
              documentId: tr.id,
              ownerId: ctx.user.id,
              content: input.content,
            });
          } catch (error) {
            throw new TRPCError({
              code: "PRECONDITION_FAILED",
              message: error instanceof Error ? error.message : "Não foi possível reorientar o TR antes da execução.",
              cause: error,
            });
          }
        }),
      regenerateInitialTR: protectedProcedure.input(z.object({ taskId: z.number().int().positive() })).mutation(async ({ input, ctx }) => {
        const task = await db.getTaskById(input.taskId);
        if (!task || task.createdBy !== ctx.user.id) throw new TRPCError({ code: "NOT_FOUND", message: "Somente o operador que criou a missão pode corrigir ou validar seu TR." });
        const pausedStatusId = await db.getTaskStatusIdByName("PAUSED");
        const stagedStatusId = await db.getTaskStatusIdByName("STAGED");
        if (![pausedStatusId, stagedStatusId].includes(task.statusId) || task.manusTaskId) {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "A regeneração do TR exige missão PAUSED ou STAGED ainda sem execução externa." });
        }
        if (task.parentTaskId != null) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "O TR pertence à missão principal; tarefas-filhas não podem alterá-lo." });
        const docs = await db.getMissionDocumentsForTask(input.taskId, ctx.user.id, false);
        const tr = docs.find((document) => document.typeKey === "TR" && document.documentKey === "TR");
        if (!tr?.latestVersion || tr.latestVersion.state !== "DRAFT") {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "A regeneração só é permitida enquanto o TR inicial estiver em DRAFT." });
        }
        const content = await generateInitialMissionTR(task.title, task.description);
        return db.createMissionDocumentRevision({
          taskId: input.taskId, documentId: tr.id, ownerId: ctx.user.id, canViewAll: false,
          version: {
            content, state: "AWAITING_HUMAN_VALIDATION", authorType: "SOFIA",
            provenance: { origin: "HUMAN", source: "operator_requested_regeneration", supersedesVersion: tr.latestVersion.version },
            changeSummary: "SOFIA regenerou o TR inicial após falha anterior",
            publishedAt: new Date(),
          },
        });
      }),
      validateTR: protectedProcedure.input(z.object({ taskId: z.number().int().positive() })).mutation(async ({ input, ctx }) => {
        const task = await db.getTaskById(input.taskId);
        if (!task || task.createdBy !== ctx.user.id) throw new TRPCError({ code: "NOT_FOUND", message: "Somente o operador que criou a missão pode corrigir ou validar seu TR." });
        const pausedStatusId = await db.getTaskStatusIdByName("PAUSED");
        const stagedStatusId = await db.getTaskStatusIdByName("STAGED");
        if (![pausedStatusId, stagedStatusId].includes(task.statusId) || task.manusTaskId) {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "A validação do TR exige missão PAUSED ou STAGED ainda sem execução externa." });
        }
        if (task.parentTaskId != null) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "O TR pertence à missão principal; tarefas-filhas não podem alterá-lo." });
        const docs = await db.getMissionDocumentsForTask(input.taskId, ctx.user.id, false);
        const tr = docs.find((document) => document.typeKey === "TR" && document.documentKey === "TR");
        if (!tr?.latestVersion || !["AWAITING_HUMAN_VALIDATION", "VALIDATED"].includes(tr.latestVersion.state)) {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Não existe uma versão do TR aguardando validação." });
        }
        const current = await db.getMissionDocumentVersionForTask(input.taskId, tr.id, tr.latestVersion.version, ctx.user.id, false);
        if (!current) throw new TRPCError({ code: "NOT_FOUND", message: "Conteúdo do TR não encontrado." });
        const validated = tr.latestVersion.state === "VALIDATED"
          ? current.version
          : await db.createMissionDocumentRevision({
            taskId: input.taskId, documentId: tr.id, ownerId: ctx.user.id, canViewAll: false,
            version: {
              content: current.version.content, state: "VALIDATED", authorType: "HUMAN", authorUserId: ctx.user.id,
              provenance: { origin: "HUMAN", action: "explicit_tr_validation", validatedVersion: tr.latestVersion.version },
              changeSummary: "Validação explícita pelo operador da versão " + tr.latestVersion.version,
              publishedAt: new Date(),
            },
          });
        if (!(await db.hasValidatedMissionTR(input.taskId))) {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "A versão vigente do TR não está validada." });
        }
        // TR approval is the sole human authorization gate. The receiving agent
        // creates CHECKPOINT, HANDOFF, BP, FR and FOR after dispatch; the system
        // only queues the approved mission for an eligible agent.
        await db.updateTaskStatus(input.taskId, stagedStatusId);
        await db.updateTaskExecution(input.taskId, { manusStatus: "dispatch_pending" });

        // GitHub is a fallback mirror only. A mirror/API/JSON failure must not
        // roll back or present the already-persisted TR approval as failed.
        let githubSyncStatus: "synced" | "failed" | "pending" = "pending";
        try {
          const githubMirror = await mirrorMissionToGitHub(input.taskId);
          githubSyncStatus = githubMirror.status === "synced" ? "synced" : "failed";
        } catch (error) {
          githubSyncStatus = "failed";
          console.error("[Tasks] TR validated and dispatch queued; GitHub fallback mirror failed:", error);
        }

        return {
          validatedVersion: validated.version,
          statusId: stagedStatusId,
          manusStatus: "dispatch_pending",
          dispatchQueued: true,
          blueprintResponsibility: "AGENT",
          githubSyncStatus,
        };
      }),

    }),

    list: protectedProcedure.query(async ({ ctx }) => {
      return db.getAllTasks(ctx.user.id, ctx.user.role === "admin");
    }),

    listAll: protectedProcedure.query(async ({ ctx }) => {
      return db.getAllTasks(ctx.user.id, ctx.user.role === "admin");
    }),

    create: protectedProcedure
      .input(z.object({
        agentId: z.number().optional(),
        title: z.string().min(1),
        description: z.string().optional(),
        missionClass: z.enum(["GOVERNANCE", "OPERATIONAL", "RESEARCH", "PRODUCT", "INFRASTRUCTURE", "OTHER"]).optional(),
        statusId: z.number(),
        priorityId: z.number(),
        parentTaskId: z.number().optional(),
        dueDate: z.date().optional(),
      }))
      .mutation(async ({ input, ctx }) => {
        if (input.parentTaskId !== undefined) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Tarefas-filhas são criadas pelo orquestrador a partir da missão principal, não pelo formulário de nova missão." });
        }
        // Verify the document catalog before creating the task row. Without migration
        // 0010, creating the mission first would leave an orphan task with no ORIGINAL_REQUEST/TR.
        let activeDocumentTypes: Awaited<ReturnType<typeof db.getMissionDocumentTypes>>;
        try {
          activeDocumentTypes = await db.getMissionDocumentTypes();
        } catch (error) {
          throw new TRPCError({
            code: "PRECONDITION_FAILED",
            message: "O catálogo documental da missão não está disponível. A migration 0010 precisa ser aplicada antes de criar missões.",
            cause: error,
          });
        }
        const activeTypeKeys = new Set(activeDocumentTypes.map((documentType) => documentType.typeKey));
        const missingRequiredTypes = ["ORIGINAL_REQUEST", "TR", "BLUEPRINT"].filter((typeKey) => !activeTypeKeys.has(typeKey));
        if (missingRequiredTypes.length > 0) {
          throw new TRPCError({
            code: "PRECONDITION_FAILED",
            message: "Tipos documentais obrigatórios inativos ou ausentes: " + missingRequiredTypes.join(", "),
          });
        }

        // Human-origin missions stay PAUSED until the initial TR is validated.
        const pausedStatusId = await db.getTaskStatusIdByName("PAUSED");
        if (!pausedStatusId) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "O status PAUSED não está configurado; criação segura bloqueada." });

        let trGenerationError: string | null = null;
        let trContent: string;
        let trState = "AWAITING_HUMAN_VALIDATION";
        try {
          trContent = await generateInitialMissionTR(input.title, input.description);
        } catch (error) {
          trGenerationError = error instanceof Error ? error.message : "Falha ao gerar o TR inicial.";
          trState = "DRAFT";
          trContent = [
            "# TR inicial — " + input.title, "",
            "**Estado:** DRAFT — geração cognitiva pendente; validação indisponível.",
            "**Origem:** solicitação humana registrada no documento Solicitação original.", "",
            "## Informações disponíveis",
            "- Título declarado: " + input.title,
            "- Descrição declarada: " + (input.description?.trim() || "Não informada."), "",
            "## Limite de conhecimento",
            "A interpretação da SOFIA não foi concluída. Nenhuma motivação, decisão, escopo adicional ou resultado foi presumido."
          ].join("\n");
        }

        const originalContent = [
          "# Solicitação original — " + input.title, "",
          "**Origem:** operador humano (usuário #" + ctx.user.id + ")",
          "**Registrada em:** " + new Date().toISOString(), "",
          "## Descrição original", input.description?.trim() || "Nenhuma descrição adicional foi fornecida."
        ].join("\n");

        let created: Awaited<ReturnType<typeof db.createMissionWithInitialDocuments>>;
        try {
          created = await db.createMissionWithInitialDocuments({
            task: {
              agentId: input.agentId,
              createdBy: ctx.user.id,
              missionClass: input.missionClass ?? "OPERATIONAL",
              title: input.title,
              description: input.description,
              statusId: pausedStatusId,
              priorityId: input.priorityId,
              dueDate: input.dueDate,
              manusStatus: "awaiting_tr_validation",
            },
            originalRequest: {
              content: originalContent,
              state: "PUBLISHED",
              authorType: "HUMAN",
              authorUserId: ctx.user.id,
              provenance: { origin: "HUMAN", source: "tasks.create" },
              changeSummary: "Snapshot imutável da solicitação original",
            },
            tr: {
              content: trContent,
              state: trState,
              authorType: "SOFIA",
              provenance: { origin: "HUMAN", source: "tasks.create", originalRequestDocumentKey: "ORIGINAL_REQUEST" },
              changeSummary: "Primeira compreensão da missão pela SOFIA; aguardando validação humana",
              publishedAt: trState === "AWAITING_HUMAN_VALIDATION" ? new Date() : null,
            },
          });
        } catch (error) {
          console.error("[Tasks] Atomic mission/document creation failed:", error);
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "A missão e seus documentos iniciais não puderam ser persistidos. Nenhuma missão parcial foi criada.",
            cause: error,
          });
        }

        // GitHub mirroring is deliberately outside the DB transaction and occurs
        // only after the mission + mandatory source documents are safely persisted.
        const mirror = await mirrorTaskToGitHub({
          ...created,
          createdBy: ctx.user.id,
          creatorType: "user",
          creatorName: ctx.user.name,
          creatorEmail: ctx.user.email,
        });
        await db.updateTaskGitHubSync(created.id, {
          missionKey: mirror.missionKey,
          githubPath: mirror.path,
          githubSha: mirror.sha,
          githubSyncStatus: mirror.status,
          githubSyncError: mirror.error ?? null,
        });

        return {
          ...created,
          missionKey: mirror.missionKey,
          githubPath: mirror.path,
          githubSyncStatus: mirror.status,
          trState,
          trGenerationError,
        };
      }),

    createSystem: systemProcedure
      .input(z.object({
        title: z.string().trim().min(1).max(255),
        description: z.string().trim().max(OPERATOR_MESSAGE_MAX_LENGTH).optional(),
        missionClass: z.enum(["GOVERNANCE", "OPERATIONAL", "RESEARCH", "PRODUCT", "INFRASTRUCTURE", "OTHER"]).optional(),
      }))
      .mutation(async ({ input }) => {
        const systemUser = await db.getOrCreateSofiaSystemUser();
        return createSystemMission({
          title: input.title,
          description: input.description,
          systemUserId: systemUser.id,
          missionClass: input.missionClass,
        });
      }),

    getById: protectedProcedure
      .input(z.object({ id: z.number().int().positive() }))
      .query(async ({ input, ctx }) => {
        const task = await db.getTaskById(input.id);
        if (!task || (task.createdBy !== ctx.user.id && task.ownerUserId !== ctx.user.id && ctx.user.role !== "admin")) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Missão não encontrada ou sem permissão de acesso." });
        }
        return task;
      }),

    getByAgent: protectedProcedure
      .input(z.object({ agentId: z.number() }))
      .query(async ({ input, ctx }) => {
        return db.getTasksByAgentIdForOwner(input.agentId, ctx.user.id, ctx.user.role === "admin");
      }),

    getChildren: protectedProcedure
      .input(z.object({ taskId: z.number().int().positive() }))
      .query(async ({ input, ctx }) => {
        const parent = await db.getTaskById(input.taskId);
        if (!parent || (parent.createdBy !== ctx.user.id && ctx.user.role !== "admin")) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Missão não encontrada ou sem permissão de acesso." });
        }
        return db.getTasksByParentId(input.taskId);
      }),

    updateStatus: protectedProcedure
      .input(z.object({
        id: z.number(),
        statusId: z.number(),
      }))
      .mutation(async ({ input, ctx }) => {
        const task = await db.getTaskById(input.id);
        if (!task || (task.createdBy !== ctx.user.id && task.ownerUserId !== ctx.user.id && ctx.user.role !== "admin")) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Missão não encontrada ou sem permissão de acesso." });
        }
        const requestedStatus = (await db.getTaskStatusNameById(input.statusId))?.toUpperCase();
        const currentStatus = (await db.getTaskStatusNameById(task.statusId))?.toUpperCase();
        if (requestedStatus === "DISPATCHED") {
          throw new TRPCError({
            code: "PRECONDITION_FAILED",
            message: "DISPATCHED é um estado reservado ao despachante; não pode ser definido manualmente.",
          });
        }
        if (requestedStatus === "PROGRESS" && currentStatus !== "PROGRESS") {
          throw new TRPCError({
            code: "PRECONDITION_FAILED",
            message: "PROGRESS só pode ser aplicado após a confirmação externa de execução pelo executor.",
          });
        }
        if (requestedStatus === "STAGED" && !(await db.hasValidatedMissionTR(input.id))) {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "A missão não pode entrar em STAGED sem TR vigente validado; os artefatos operacionais serão criados pelo agente executor após o despacho." });
        }
        if (
          requestedStatus === "PAUSED"
          && currentStatus === "PROGRESS"
          && task.manusTaskId
          && !["stopped", "waiting_credit"].includes((task.manusStatus ?? "").toLowerCase())
        ) {
          throw new TRPCError({
            code: "PRECONDITION_FAILED",
            message: "A execução externa ainda não está pausada. Use a operação de pausa, que confirma o estado na Manus antes de alterar o estado local.",
          });
        }
        const result = await db.updateTaskStatus(input.id, input.statusId);
        if (task.missionKey) {
          const mirror = await mirrorTaskToGitHub({
            ...task,
            statusId: input.statusId,
          });
          await db.updateTaskGitHubSync(input.id, {
            missionKey: mirror.missionKey,
            githubPath: mirror.path,
            githubSha: mirror.sha,
            githubSyncStatus: mirror.status,
            githubSyncError: mirror.error ?? null,
          });
        }
        return result;
      }),

    pauseExecution: protectedProcedure
      .input(z.object({ taskId: z.number().int().positive() }))
      .mutation(async ({ input, ctx }) => {
        const task = await db.getTaskById(input.taskId);
        if (!task || (task.createdBy !== ctx.user.id && task.ownerUserId !== ctx.user.id && ctx.user.role !== "admin")) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Missão não encontrada ou sem permissão de acesso." });
        }
        const currentStatus = (await db.getTaskStatusNameById(task.statusId))?.toUpperCase();
        if (currentStatus !== "PROGRESS") {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Somente uma tarefa em PROGRESS pode solicitar pausa da execução externa." });
        }
        if (!task.agentId || !task.manusTaskId) {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "A tarefa não possui executor e execução Manus atribuídos." });
        }

        let pauseResult: Awaited<ReturnType<typeof stopManusTask>>;
        try {
          pauseResult = await stopManusTask(task, task.manusStatus === "manual_pause_pending");
        } catch (error) {
          throw new TRPCError({
            code: "BAD_GATEWAY",
            message: error instanceof Error ? error.message : "Não foi possível confirmar a pausa na Manus.",
            cause: error,
          });
        }

        const pauseConfirmed = pauseResult.hasRunningBackgroundJobs === false;
        if (pauseConfirmed) {
          const pausedStatusId = await db.getTaskStatusIdByName("PAUSED");
          await db.updateTaskExecution(task.id, { manusStatus: "stopped", completedAt: null });
          await db.updateTaskStatus(task.id, pausedStatusId);
          if (task.missionKey) {
            const mirror = await mirrorTaskToGitHub({ ...task, statusId: pausedStatusId });
            await db.updateTaskGitHubSync(task.id, {
              missionKey: mirror.missionKey,
              githubPath: mirror.path,
              githubSha: mirror.sha,
              githubSyncStatus: mirror.status,
              githubSyncError: mirror.error ?? null,
            });
          }
        } else {
          await db.updateTaskExecution(task.id, { manusStatus: "manual_pause_pending", completedAt: null });
        }

        try {
          const eventType = await db.getOrCreateActivityEventType(
            pauseConfirmed ? "task_execution_paused" : "task_execution_pause_pending",
          );
          await db.createActivityLog({
            agentId: task.agentId,
            taskId: task.id,
            eventTypeId: eventType.id,
            details: pauseConfirmed
              ? "Execução Manus confirmada como stopped, sem processos em segundo plano ativos. Estado local alterado para PAUSED."
              : "Solicitação de pausa enviada. A Manus informou processos em segundo plano ativos ou não confirmou esse campo; a tarefa permanece PROGRESS até confirmação segura.",
          });
        } catch (error) {
          console.warn("[Tasks] Could not record execution pause activity:", error);
        }

        return {
          paused: pauseConfirmed,
          pending: !pauseConfirmed,
          externalStatus: pauseResult.status,
          hasRunningBackgroundJobs: pauseResult.hasRunningBackgroundJobs,
        };
      }),

    resumeExecution: protectedProcedure
      .input(z.object({ taskId: z.number().int().positive() }))
      .mutation(async ({ input, ctx }) => {
        const task = await db.getTaskById(input.taskId);
        if (!task || (task.createdBy !== ctx.user.id && task.ownerUserId !== ctx.user.id && ctx.user.role !== "admin")) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Missão não encontrada ou sem permissão de acesso." });
        }
        const currentStatus = (await db.getTaskStatusNameById(task.statusId))?.toUpperCase();
        if (currentStatus !== "PAUSED") {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Somente uma tarefa em PAUSED pode solicitar retomada." });
        }
        if (!task.agentId || !task.manusTaskId) {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "A tarefa não possui executor e execução Manus para retomar." });
        }

        let resumeResult: Awaited<ReturnType<typeof resumeManusTask>>;
        try {
          resumeResult = await resumeManusTask(task);
        } catch (error) {
          throw new TRPCError({
            code: "BAD_GATEWAY",
            message: error instanceof Error ? error.message : "Não foi possível confirmar a retomada na Manus.",
            cause: error,
          });
        }

        if (resumeResult.resumed) {
          const progressStatusId = await db.getTaskStatusIdByName("PROGRESS");
          await db.updateTaskExecution(task.id, { manusStatus: "running", completedAt: null });
          await db.updateTaskStatus(task.id, progressStatusId);
          if (task.missionKey) {
            const mirror = await mirrorTaskToGitHub({ ...task, statusId: progressStatusId });
            await db.updateTaskGitHubSync(task.id, {
              missionKey: mirror.missionKey,
              githubPath: mirror.path,
              githubSha: mirror.sha,
              githubSyncStatus: mirror.status,
              githubSyncError: mirror.error ?? null,
            });
          }
        } else {
          await db.updateTaskExecution(task.id, { manusStatus: "manual_resume_pending", completedAt: null });
        }

        try {
          const eventType = await db.getOrCreateActivityEventType(
            resumeResult.resumed ? "task_execution_resumed" : "task_execution_resume_pending",
          );
          await db.createActivityLog({
            agentId: task.agentId,
            taskId: task.id,
            eventTypeId: eventType.id,
            details: resumeResult.resumed
              ? "Retomada confirmada pela Manus; estado local alterado para PROGRESS."
              : `Instrução de retomada aceita, mas o estado externo ainda é ${resumeResult.status}; a tarefa permanece PAUSED até confirmação.`,
          });
        } catch (error) {
          console.warn("[Tasks] Could not record execution resume activity:", error);
        }

        return {
          resumed: resumeResult.resumed,
          pending: !resumeResult.resumed,
          externalStatus: resumeResult.status,
        };
      }),

    factorize: protectedProcedure
      .input(z.object({ taskId: z.number().int().positive() }))
      .mutation(async ({ input, ctx }) => {
        const task = await db.getTaskById(input.taskId);
        if (!task || (task.createdBy !== ctx.user.id && task.ownerUserId !== ctx.user.id && ctx.user.role !== "admin")) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Missão não encontrada." });
        }
        return SofiaOrchestrator.factorizeTask(task);
      }),

    start: protectedProcedure
      .input(z.object({ taskId: z.number().int().positive() }))
      .mutation(async ({ input, ctx }) => {
        const task = await db.getTaskById(input.taskId);
        if (!task || (task.createdBy !== ctx.user.id && task.ownerUserId !== ctx.user.id && ctx.user.role !== "admin")) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Missão não encontrada." });
        }

        try {
          return await SofiaOrchestrator.startTask(input.taskId);
        } catch (error) {
          console.error(`[Tasks] Failed to start task ${input.taskId}:`, error);
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: error instanceof Error ? error.message : "Não foi possível iniciar a missão.",
            cause: error,
          });
        }
      }),

    consolidate: protectedProcedure
      .input(z.object({ taskId: z.number().int().positive() }))
      .mutation(async ({ input, ctx }) => {
        const task = await db.getTaskById(input.taskId);
        if (!task || (task.createdBy !== ctx.user.id && task.ownerUserId !== ctx.user.id && ctx.user.role !== "admin")) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Tarefa não encontrada." });
        }

        const report = await SofiaOrchestrator.consolidateResults(input.taskId);
        return uploadConsolidatedTaskReport(input.taskId, report);
      }),

    getConsolidatedReport: protectedProcedure
      .input(z.object({ taskId: z.number().int().positive() }))
      .query(async ({ input, ctx }) => {
        const task = await db.getTaskById(input.taskId);
        if (!task || (task.createdBy !== ctx.user.id && task.ownerUserId !== ctx.user.id && ctx.user.role !== "admin")) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Tarefa não encontrada." });
        }
        return getConsolidatedTaskReport(input.taskId);
      }),

    listArtifacts: protectedProcedure
      .input(z.object({ taskId: z.number().int().positive() }))
      .query(async ({ input, ctx }) => {
        const task = await db.getTaskById(input.taskId);
        if (!task) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Tarefa não encontrada ou sem permissão de acesso." });
        }
        const ownerId = task.ownerUserId ?? task.createdBy;
        if (ownerId !== ctx.user.id && ctx.user.role !== "admin") {
          throw new TRPCError({ code: "NOT_FOUND", message: "Tarefa não encontrada ou sem permissão de acesso." });
        }
        return listTaskArtifacts(task.id, ownerId);
      }),
  }),

  // ============================================
  // MESSAGES ROUTER
  // ============================================
  messages: router({
    types: protectedProcedure.query(async () => db.getAllMessageTypes()),

    getGeneral: protectedProcedure.query(async ({ ctx }) =>
      ctx.user.role === "admin" ? db.getAllGeneralMessages(500) : db.getMessagesByOwner(ctx.user.id, null, 200)
    ),

    createGeneral: protectedProcedure
      .input(z.object({
        parentMessageId: z.number().int().positive().optional(),
        typeId: z.number().int().positive(),
        content: z.string().trim().min(1).max(OPERATOR_MESSAGE_MAX_LENGTH),
      }))
      .mutation(async ({ input, ctx }) => {
        const messageType = await db.getMessageTypeById(input.typeId);
        if (!messageType) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Tipo de interação inválido." });
        }
        if (messageType.name.toLowerCase() === "reply" && input.parentMessageId === undefined) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Uma resposta precisa estar vinculada à mensagem original." });
        }

        if (input.parentMessageId !== undefined) {
          const parent = await db.getMessageByIdForOwner(input.parentMessageId, ctx.user.id);
          if (!parent || parent.taskId !== null) {
            throw new TRPCError({ code: "BAD_REQUEST", message: "A mensagem original não pertence à conversa geral desta conta." });
          }
        }

        const content = normalizeOperatorMessage(input.content);
        const message = await db.createMessage({
          taskId: null,
          senderId: ctx.user.id,
          parentMessageId: input.parentMessageId,
          typeId: input.typeId,
          content,
        });
        let assistantContent: string;
        let responseStatus: "replied" | "failed" = "replied";
        let createdMission: Awaited<ReturnType<typeof createMissionFromGeneralMessage>> | null = null;
        const normalizedTypeName = messageType.name.toLowerCase().replace(/[\s_-]/g, "");

        if (normalizedTypeName === "createtask") {
          try {
            createdMission = await createMissionFromGeneralMessage({
              content,
              operator: { id: ctx.user.id, name: ctx.user.name, email: ctx.user.email },
            });
            assistantContent = [
              "Missão criada e registrada com sucesso.",
              "ID: #" + createdMission.id,
              "Chave: " + (createdMission.missionKey ?? "pendente"),
              "Estado inicial: PAUSED — aguardando validação do TR.",
              "Prioridade inicial: " + createdMission.priorityName + ".",
              createdMission.trGenerationError
                ? "A geração do TR ficou pendente: " + createdMission.trGenerationError
                : "O TR inicial foi gerado e aguarda sua validação.",
              "A solicitação original permanece preservada nesta conversa geral.",
            ].join("\n");
          } catch (error) {
            console.error("[Messages] Mission creation from general conversation failed:", error);
            assistantContent = "A solicitação foi registrada na conversa geral, mas a missão não foi criada. " +
              (error instanceof Error ? error.message : "Ocorreu um erro inesperado.");
            responseStatus = "failed";
          }
        } else {
          const previousMessages = await db.getMessagesByOwner(ctx.user.id, null, 30);
          try {
          const response = await invokeLLM({
            messages: buildSofiaGeneralConversation(previousMessages),
            tools: SOFIA_GENERAL_MESSAGE_TOOLS,
            toolChoice: "auto",
            maxTokens: 2500,
          });
          const assistantTurn = response.choices?.[0]?.message;
          const systemMissionCall = assistantTurn?.tool_calls?.find(
            (call) => call.function.name === "create_system_mission"
          );
          const overviewCall = assistantTurn?.tool_calls?.find(
            (call) => call.function.name === "inspect_task_overview"
          );

          if (systemMissionCall) {
            if (ctx.user.role !== "admin") {
              assistantContent = "A criação de missões de origem sistêmica exige perfil administrador. Nenhuma missão foi criada.";
            } else {
              try {
                const toolInput = z.object({
                  title: z.string().trim().min(1).max(255),
                  description: z.string().trim().max(OPERATOR_MESSAGE_MAX_LENGTH).optional(),
                }).parse(JSON.parse(systemMissionCall.function.arguments || "{}"));
                const systemMission = await createSystemMission({
                  title: toolInput.title,
                  description: toolInput.description,
                  systemUserId: ctx.user.id,
                });
                assistantContent = [
                  "Missão de origem sistêmica criada e registrada.",
                  "ID: #" + systemMission.id,
                  "Chave: " + (systemMission.missionKey ?? "pendente"),
                  "TR: VALIDATED automaticamente pela política de missão sistêmica.",
                  "Estado: STAGED.",
                  "Sincronização GitHub: " + systemMission.githubSyncStatus + ".",
                  systemMission.dispatchStatus === "dispatch_pending"
                    ? "Despacho: liberado para o heartbeat. A execução ainda depende das verificações de governança, agente elegível e créditos."
                    : "Despacho: aguardando sincronização confirmada no GitHub; o heartbeat tentará novamente após a reconciliação.",
                ].join("\n");
              } catch (error) {
                console.error("[Messages] System mission tool failed:", error);
                assistantContent = "A SOFIA não conseguiu criar a missão sistêmica. " +
                  (error instanceof Error ? error.message : "Ocorreu um erro inesperado.");
                responseStatus = "failed";
              }
            }
          } else if (overviewCall) {
            const accountTasks = await db.getAllTasks(ctx.user.id, ctx.user.role === "admin");
            const taskSnapshots = await Promise.all(accountTasks.map(async (task) => ({
              id: task.id,
              title: task.title,
              status: await db.getTaskStatusNameById(task.statusId),
              parentTaskId: task.parentTaskId,
            })));
            const countByStatus = (items: typeof taskSnapshots) => items.reduce((counts: Record<string, number>, task) => {
              const status = task.status ?? "UNKNOWN";
              counts[status] = (counts[status] ?? 0) + 1;
              return counts;
            }, {});
            const missionSnapshots = taskSnapshots.filter((task) => task.parentTaskId === null);
            const snapshot = {
              source: "database_read_only_task_overview",
              observedAt: new Date().toISOString(),
              totalMissions: missionSnapshots.length,
              missionStatusCounts: countByStatus(missionSnapshots),
              totalTasks: taskSnapshots.length,
              taskStatusCounts: countByStatus(taskSnapshots),
              tasks: taskSnapshots,
              scope: ctx.user.role === "admin" ? "all accounts" : "authenticated account only",
            };
            const followUp = await invokeLLM({
              messages: [
                ...buildSofiaGeneralConversation(previousMessages),
                {
                  role: "user",
                  content: "Resultado da consulta somente leitura inspect_task_overview. Responda usando exclusivamente os dados deste snapshot; não afirme que houve alteração:\\n" + JSON.stringify(snapshot),
                },
              ],
              toolChoice: "none",
              maxTokens: 2500,
            });
            assistantContent = extractTextContent(followUp.choices?.[0]?.message?.content);
          } else {
            assistantContent = extractTextContent(assistantTurn?.content);
          }
          if (!assistantContent) {
            assistantContent = "Recebi sua interação, mas não consegui produzir uma resposta textual.";
            responseStatus = "failed";
          }
        } catch (error) {
          console.error("[Messages] General Sofia response failed:", error);
          assistantContent = "A interação foi registrada, mas a Sofia não conseguiu responder agora. Tente novamente mais tarde.";
          responseStatus = "failed";
          }
        }

        const allTypes = await db.getAllMessageTypes();
        const replyType = allTypes.find((type) => type.name.toLowerCase() === "reply");
        const reply = await db.createMessage({
          taskId: null,
          senderId: ctx.user.id,
          parentMessageId: message.id,
          typeId: replyType?.id ?? input.typeId,
          content: assistantContent,
          isAssistant: true,
        });

        return { message, reply, responseStatus, createdMission };
      }),

    create: protectedProcedure
      .input(z.object({
        taskId: z.number().int().positive(),
        parentMessageId: z.number().int().positive().optional(),
        typeId: z.number().int().positive(),
        content: z.string().trim().min(1).max(OPERATOR_MESSAGE_MAX_LENGTH),
      }))
      .mutation(async ({ input, ctx }) => {
        const task = await db.getTaskById(input.taskId);
        if (!task || (task.createdBy !== ctx.user.id && task.ownerUserId !== ctx.user.id && ctx.user.role !== "admin")) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Missão não encontrada ou sem permissão de acesso." });
        }

        const messageType = await db.getMessageTypeById(input.typeId);
        if (!messageType) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Tipo de mensagem inválido." });
        }
        if (messageType.name.toLowerCase() === "createtask") {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Solicitações de criação de missão devem ser registradas na conversa geral, sem taskId." });
        }
        if (messageType.name.toLowerCase() === "reply" && input.parentMessageId === undefined) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Uma resposta precisa estar vinculada à mensagem original." });
        }
        if (input.parentMessageId !== undefined) {
          const parentMessage = await db.getMessageByIdForTask(input.parentMessageId, input.taskId);
          const ownedParent = await db.getMessageByIdForOwner(input.parentMessageId, ctx.user.id);
          if (!parentMessage || !ownedParent) {
            throw new TRPCError({ code: "BAD_REQUEST", message: "A mensagem pai não pertence à missão selecionada." });
          }
        }

        const content = normalizeOperatorMessage(input.content);
        const operatorMessage = await db.createMessage({
          taskId: input.taskId,
          senderId: ctx.user.id,
          parentMessageId: input.parentMessageId,
          typeId: input.typeId,
          content,
        });
        const previousMessages = await db.getMessagesByOwner(ctx.user.id, input.taskId, 30);

        let assistantContent: string;
        let responseStatus: "replied" | "pending" | "failed" = "replied";
        try {
          const response = await invokeLLM({
            messages: buildSofiaConversation(task, previousMessages),
            tools: SOFIA_MESSAGE_TOOLS,
            toolChoice: "auto",
          });
          const assistantTurn = response.choices?.[0]?.message;
          const inspectCall = assistantTurn?.tool_calls?.find(
            (call) => call.function.name === "inspect_current_mission"
          );
          const eligibilityCall = assistantTurn?.tool_calls?.find(
            (call) => call.function.name === "inspect_agent_eligibility"
          );
          const forwardCall = assistantTurn?.tool_calls?.find(
            (call) => call.function.name === "forward_operator_instruction_to_assigned_agent"
          );

          const requestedOperations = [inspectCall, eligibilityCall, forwardCall].filter(Boolean);
          if (requestedOperations.length > 1) {
            throw new Error("A Sofia solicitou operações incompatíveis na mesma resposta.");
          }

          if (inspectCall) {
            const missionRootId = await db.getMissionRootTaskId(input.taskId);
            const missionRoot = missionRootId ? await db.getTaskById(missionRootId) : null;
            if (!missionRoot || (missionRoot.createdBy !== ctx.user.id && ctx.user.role !== "admin")) {
              throw new TRPCError({ code: "NOT_FOUND", message: "Missão principal não encontrada ou sem permissão de acesso." });
            }

            const childTasks = await db.getTasksByParentId(missionRoot.id);
            const relatedTasks = [
              missionRoot,
              ...childTasks.filter((child) => child.createdBy === missionRoot.createdBy),
            ];
            const [taskSnapshots, availableAgentRecords, executionReady] = await Promise.all([
              Promise.all(relatedTasks.map(async (relatedTask) => ({
                missionId: missionRoot.id,
                taskId: relatedTask.id,
                title: relatedTask.title,
                parentTaskId: relatedTask.parentTaskId,
                status: await db.getTaskStatusNameById(relatedTask.statusId),
                agentId: relatedTask.agentId,
                agentPinned: relatedTask.agentPinned,
                agentTaskId: relatedTask.manusTaskId,
                agentTaskStatus: relatedTask.manusStatus,
                creditsUsed: relatedTask.creditsUsed,
                completedAt: relatedTask.completedAt?.toISOString?.() ?? null,
              }))),
              db.getAgentsByOwnerId(missionRoot.createdBy, ctx.user.role === "admin"),
              db.hasExecutionReadyMissionDocuments(missionRoot.id),
            ]);

            const assignedAgentIds = new Set(taskSnapshots.map((item) => item.agentId).filter((id): id is number => typeof id === "number"));
            const observedAt = new Date();
            const assignedAgents = availableAgentRecords
              .filter((agent) => agent.ownerId === missionRoot.createdBy && assignedAgentIds.has(agent.id))
              .map((agent) => {
                const creditsUpdatedAt = agent.creditsUpdatedAt instanceof Date
                  ? agent.creditsUpdatedAt
                  : agent.creditsUpdatedAt ? new Date(agent.creditsUpdatedAt) : null;
                const creditAgeMs = creditsUpdatedAt ? observedAt.getTime() - creditsUpdatedAt.getTime() : null;
                return {
                  agentId: agent.id,
                  name: agent.name,
                  status: agent.status,
                  connectionStatus: agent.connectionStatus,
                  version: agent.version,
                  lastHeartbeat: agent.lastHeartbeat instanceof Date ? agent.lastHeartbeat.toISOString() : agent.lastHeartbeat ?? null,
                  creditsRemaining: agent.creditsRemaining,
                  creditsUpdatedAt: creditsUpdatedAt?.toISOString() ?? null,
                  creditSnapshotFresh: creditAgeMs !== null && creditAgeMs >= 0 && creditAgeMs <= 60_000,
                };
              });

            const missionSnapshot = {
              source: "database_read_only_snapshot",
              observedAt: observedAt.toISOString(),
              mission: {
                missionId: missionRoot.id,
                title: missionRoot.title,
                description: missionRoot.description,
                status: await db.getTaskStatusNameById(missionRoot.statusId),
                createdAt: missionRoot.createdAt?.toISOString?.() ?? null,
                updatedAt: missionRoot.updatedAt?.toISOString?.() ?? null,
                executionDocumentsReady: executionReady,
              },
              tasks: taskSnapshots,
              assignedAgents,
              interpretationLimits: [
                "Créditos são o último snapshot persistido, não uma consulta em tempo real à Manus.",
                "Status online/conectado não significa elegibilidade para nova atribuição.",
                "Esta consulta não altera missão, agente, prioridade, execução ou créditos.",
                "Somente a missão aberta, sua raiz e suas tarefas-filhas diretas foram consultadas.",
              ],
            };

            const followUp = await invokeLLM({
              messages: [
                ...buildSofiaConversation(task, previousMessages),
                {
                  role: "user",
                  content: "Resultado da ferramenta somente leitura inspect_current_mission. Use estes dados como fonte factual; não infira elegibilidade ou ações não executadas:\\n" + JSON.stringify(missionSnapshot),
                },
              ],
              toolChoice: "none",
              maxTokens: 2500,
            });
            assistantContent = extractTextContent(followUp.choices?.[0]?.message?.content)
              || "Consultei os dados da missão, mas não consegui produzir uma síntese textual.";
            if (assistantContent.startsWith("Consultei os dados")) responseStatus = "failed";
          } else if (eligibilityCall) {
            const firstEligibleAgentId = await SofiaOrchestrator.getFirstEligibleAgentId(
              task.agentPinned ? input.taskId : undefined,
            );
            const snapshot = {
              source: "persisted_agent_eligibility_pool",
              selectionPolicy: "global_first_row_only; credits_descending",
              firstEligibleAgentId,
              hasEligibleAgent: firstEligibleAgentId != null,
              pinnedToTask: Boolean(task.agentPinned),
              warning: "A consulta lê somente o primeiro registro da fila. Não percorre candidatos, não reserva o agente e não altera seu estado.",
            };

            const followUp = await invokeLLM({
              messages: [
                ...buildSofiaConversation(task, previousMessages),
                {
                  role: "user",
                  content: "Resultado da ferramenta somente leitura inspect_agent_eligibility. Explique os critérios e os motivos de inelegibilidade usando exclusivamente os dados abaixo. Não afirme que um agente foi reservado ou que a elegibilidade está garantida no futuro:\\n" + JSON.stringify(snapshot),
                },
              ],
              toolChoice: "none",
              maxTokens: 2500,
            });
            assistantContent = extractTextContent(followUp.choices?.[0]?.message?.content)
              || "Consultei os critérios de elegibilidade, mas não consegui produzir uma síntese textual.";
            if (assistantContent.startsWith("Consultei os critérios")) responseStatus = "failed";
          } else if (forwardCall) {
            let toolArgs: { message?: string; taskId?: number };
            try {
              toolArgs = JSON.parse(forwardCall.function.arguments) as { message?: string; taskId?: number };
            } catch {
              throw new Error("A Sofia retornou argumentos inválidos para o encaminhamento.");
            }

            const forwardedMessage = toolArgs.message?.trim();
            if (!forwardedMessage || forwardedMessage.length > OPERATOR_MESSAGE_MAX_LENGTH) {
              throw new Error("A Sofia produziu uma instrução vazia ou acima do limite permitido.");
            }

            // A missão pode estar sendo executada por uma tarefa-filha. O SCP
            // continua dono da missão e resolve o executor temporário ativo.
            const missionRootId = await db.getMissionRootTaskId(input.taskId);
            const missionRoot = missionRootId ? await db.getTaskById(missionRootId) : null;
            if (!missionRoot || (missionRoot.createdBy !== ctx.user.id && ctx.user.role !== "admin")) {
              throw new TRPCError({ code: "NOT_FOUND", message: "Missão principal não encontrada ou sem permissão de acesso." });
            }

            const childTasks = await db.getTasksByParentId(missionRoot.id);
            const relatedTasks = [
              missionRoot,
              ...childTasks.filter((child) => child.createdBy === missionRoot.createdBy),
            ];
            const executionCandidates = (await Promise.all(relatedTasks.map(async (candidate) => ({
              task: candidate,
              status: (await db.getTaskStatusNameById(candidate.statusId))?.toUpperCase() ?? null,
            })))).filter(({ task: candidate, status }) =>
              status === "PROGRESS"
              && candidate.agentId != null
              && Boolean(candidate.manusTaskId)
              && !["stopped", "error", "completed"].includes((candidate.manusStatus ?? "").toLowerCase())
            );

            const executionTask = toolArgs.taskId
              ? executionCandidates.find(({ task: candidate }) => candidate.id === toolArgs.taskId)?.task
              : executionCandidates.length === 1
                ? executionCandidates[0].task
                : null;

            if (!executionTask) {
              if (executionCandidates.length > 1) {
                assistantContent = "Há mais de uma execução ativa nesta missão. Para evitar encaminhar a instrução ao executor errado, indique a etapa/tarefa de destino. Execuções ativas: "
                  + executionCandidates.map(({ task: candidate }) => `#${candidate.id} — ${candidate.title}`).join("; ") + ".";
              } else {
                assistantContent = "Não localizei uma execução externa ativa e atribuída nesta missão. A mensagem não foi encaminhada.";
              }
              responseStatus = "failed";
            } else if (!(await db.hasExecutionReadyMissionDocuments(missionRoot.id))) {
              assistantContent = "A instrução não foi enviada: a missão ainda não possui TR validado e Blueprint READY vinculado à versão vigente.";
              responseStatus = "failed";
            } else {
              const externalReply = await sendManusMessageAndWait(executionTask, forwardedMessage);
              assistantContent = externalReply
                ? `Instrução encaminhada à tarefa #${executionTask.id} — ${executionTask.title}. Resposta recebida:\n\n${externalReply}`
                : `A instrução foi enviada à execução #${executionTask.id}, mas não foi possível confirmar uma resposta dentro da janela de consulta. Isso não comprova leitura ou processamento.`;
              if (!externalReply) responseStatus = "pending";
            }
          } else {
            const generatedContent = extractTextContent(assistantTurn?.content);
            assistantContent = generatedContent
              ? generatedContent
              : "Recebi a mensagem, mas a Sofia não produziu uma resposta textual.";
            if (!generatedContent) responseStatus = "failed";
          }
        } catch (error) {
          console.error(`[Messages] Sofia response failed for task ${input.taskId}:`, error);
          assistantContent = "A mensagem foi registrada, mas a Sofia não conseguiu processá-la agora. Verifique a configuração do serviço de IA e tente novamente.";
          responseStatus = "failed";
        }

        const assistantMessage = await db.createMessage({
          taskId: input.taskId,
          senderId: ctx.user.id,
          parentMessageId: operatorMessage?.id,
          typeId: (await db.getAllMessageTypes()).find((type) => type.name.toLowerCase() === "reply")?.id ?? input.typeId,
          content: assistantContent,
          isAssistant: true,
        });

        return { message: operatorMessage, reply: assistantMessage, responseStatus };
      }),

    sendToManus: protectedProcedure
      .input(z.object({
        taskId: z.number().int().positive(),
        typeId: z.number().int().positive().optional(),
        parentMessageId: z.number().int().positive().optional(),
        content: z.string().trim().min(1).max(OPERATOR_MESSAGE_MAX_LENGTH),
      }))
      .mutation(async ({ input, ctx }) => {
        const requestedTask = await db.getTaskById(input.taskId);
        if (!requestedTask) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Missão não encontrada." });
        }
        const rootId = await db.getMissionRootTaskId(input.taskId);
        const rootTask = rootId ? await db.getTaskById(rootId) : null;
        if (!rootTask || (rootTask.createdBy !== ctx.user.id && ctx.user.role !== "admin")) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Missão não encontrada ou sem permissão de acesso." });
        }

        const childTasks = await db.getTasksByParentId(rootTask.id);
        const relatedTasks = [rootTask, ...childTasks.filter((child) => child.createdBy === rootTask.createdBy)];
        const executionCandidates = [];
        for (const candidate of relatedTasks) {
          if (!candidate.agentId || !candidate.manusTaskId) continue;
          const status = (await db.getTaskStatusNameById(candidate.statusId))?.toUpperCase() ?? null;
          const manusStatus = (candidate.manusStatus ?? "").toLowerCase();
          if (
            ["PROGRESS", "DISPATCHED"].includes(status ?? "")
            && !["stopped", "error", "completed", "waiting_credit", "execution_interrupted"].includes(manusStatus)
          ) {
            executionCandidates.push(candidate);
          }
        }

        if (executionCandidates.length === 0) {
          throw new TRPCError({
            code: "PRECONDITION_FAILED",
            message: "Não existe uma execução Manus ativa vinculada a esta missão. A mensagem não foi registrada nem enviada.",
          });
        }
        const executionTask = executionCandidates.find((candidate) => candidate.id === requestedTask.id)
          ?? (executionCandidates.length === 1 ? executionCandidates[0] : null);
        if (!executionTask) {
          throw new TRPCError({
            code: "CONFLICT",
            message: "Há mais de uma execução Manus ativa nesta missão. Abra a tarefa-filha correspondente para direcionar a mensagem ao executor correto.",
          });
        }

        const messageType = input.typeId
          ? await db.getMessageTypeById(input.typeId)
          : (await db.getAllMessageTypes()).find(
            (type) => type.name.toLowerCase().replace(/[\s_-]/g, "") === "message",
          );
        if (!messageType) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "O tipo de mensagem selecionado não está cadastrado no SCP." });
        }
        const normalizedMessageType = messageType.name.toLowerCase().replace(/[\s_-]/g, "");
        if (normalizedMessageType === "createtask") {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Solicitações de criação de missão devem usar a conversa geral com a SOFIA." });
        }
        if (normalizedMessageType === "reply" && input.parentMessageId === undefined) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Uma resposta precisa estar vinculada à mensagem original." });
        }
        if (input.parentMessageId !== undefined) {
          const parentMessage = await db.getMessageByIdForTask(input.parentMessageId, rootTask.id);
          const ownedParent = await db.getMessageByIdForOwner(input.parentMessageId, rootTask.createdBy);
          if (!parentMessage || !ownedParent) {
            throw new TRPCError({ code: "BAD_REQUEST", message: "A mensagem original não pertence à conversa desta missão." });
          }
        }

        const normalizedContent = normalizeOperatorMessage(input.content);
        const message = await db.createMessage({
          taskId: rootTask.id,
          senderId: rootTask.createdBy,
          parentMessageId: input.parentMessageId,
          typeId: messageType.id,
          content: normalizedContent,
          isAssistant: false,
          origin: "outbound_pending",
        });

        let delivery: Awaited<ReturnType<typeof sendManusMessage>>;
        try {
          delivery = await sendManusMessage(executionTask, normalizedContent);
        } catch (error) {
          await db.updateMessageOrigin(message.id, "delivery_unknown").catch((updateError) => {
            console.error("[Messages] Não foi possível atualizar o estado local da mensagem após falha de envio:", updateError);
          });
          const reason = error instanceof Error ? error.message : String(error);
          throw new TRPCError({
            code: "BAD_GATEWAY",
            message: `A Manus não confirmou o recebimento. O SCP preservou a mensagem como envio não confirmado; confira a conversa na Manus antes de reenviar. Detalhe: ${reason}`,
          });
        }

        await db.updateMessageOrigin(message.id, delivery.status === "pending_owner_review" ? "pending_review" : "outbound").catch((error) => {
          // A reconciliação posterior também reconhece outbound_pending.
          console.error("[Messages] Manus confirmou o recebimento, mas não foi possível atualizar o estado local da mensagem:", error);
        });

        try {
          await syncManusConversationForTask(rootTask);
        } catch (error) {
          console.warn(
            `[Messages] Mensagem aceita pela Manus, mas a sincronização imediata da missão #${rootTask.id} falhou:`,
            error instanceof Error ? error.message : error,
          );
        }

        return {
          message,
          deliveryStatus: delivery.status,
          requestId: delivery.requestId,
          executionTaskId: executionTask.id,
        };
      }),

    getByTask: protectedProcedure
      .input(z.object({ taskId: z.number() }))
      .query(async ({ input, ctx }) => {
        const task = await db.getTaskById(input.taskId);
        if (!task || (task.createdBy !== ctx.user.id && task.ownerUserId !== ctx.user.id && ctx.user.role !== "admin")) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Missão não encontrada ou sem permissão de acesso." });
        }
        const conversationTaskId = await db.getMissionRootTaskId(input.taskId) ?? input.taskId;
        return ctx.user.role === "admin"
          ? db.getMessagesByTaskId(conversationTaskId)
          : db.getMessagesByOwner(ctx.user.id, conversationTaskId);
      }),

    getByParentId: protectedProcedure
      .input(z.object({ parentMessageId: z.number() }))
      .query(async ({ input, ctx }) => {
        const parent = await db.getMessageByIdForOwner(input.parentMessageId, ctx.user.id);
        if (!parent && ctx.user.role !== "admin") {
          throw new TRPCError({ code: "NOT_FOUND", message: "Mensagem não encontrada ou sem permissão." });
        }
        return ctx.user.role === "admin"
          ? db.getMessagesByParentId(input.parentMessageId)
          : db.getMessagesByParentIdForOwner(input.parentMessageId, ctx.user.id);
      }),

    markAsRead: protectedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input, ctx }) => {
        const message = await db.getMessageByIdForOwner(input.id, ctx.user.id);
        if (!message && ctx.user.role !== "admin") {
          throw new TRPCError({ code: "NOT_FOUND", message: "Mensagem não encontrada ou sem permissão." });
        }
        return db.markMessageAsRead(input.id);
      }),
  }),

  // ============================================
  // ACTIVITY LOGS ROUTER
  // ============================================
  activityLogs: router({
    create: publicProcedure
      .input(z.object({
        agentId: z.number(),
        taskId: z.number().optional(),
        eventTypeId: z.number(),
        details: z.string().optional(),
      }))
      .mutation(async ({ input }) => {
        return db.createActivityLog(input);
      }),

    getByAgent: protectedProcedure
      .input(z.object({ agentId: z.number() }))
      .query(async ({ input, ctx }) => {
        return db.getActivityLogsByAgentIdForOwner(input.agentId, ctx.user.id, ctx.user.role === "admin");
      }),

    getRecent: protectedProcedure
      .input(z.object({ limit: z.number().default(50) }))
      .query(async ({ input }) => {
        return db.getRecentActivityLogs(input.limit);
      }),
  }),

  // ============================================
  // CONTEXT REPORTS ROUTER
  // ============================================
  contextReports: router({
    create: adminProcedure
      .input(z.object({
        title: z.string().min(1),
        content: z.string().min(1),
        creditsUsed: z.string().optional(),
      }))
      .mutation(async ({ input, ctx }) => {
        return db.createContextReport({
          ownerId: ctx.user.id,
          title: input.title,
          content: input.content,
          creditsUsed: input.creditsUsed,
        });
      }),

    getRecent: protectedProcedure
      .input(z.object({ limit: z.number().default(10) }))
      .query(async ({ input, ctx }) => {
        return db.getRecentContextReports(ctx.user.id, input.limit);
      }),

    updateGitHub: adminProcedure
      .input(z.object({
        id: z.number(),
        gitHubUrl: z.string().url(),
      }))
      .mutation(async ({ input }) => {
        return db.updateContextReportGitHub(input.id, input.gitHubUrl);
      }),
  }),

  // ============================================
  // ARC / PGC ROUTER
  // ============================================
  arc: router({
    ensureAssessment: protectedProcedure
      .input(z.object({ taskId: z.number().int().positive() }))
      .mutation(async ({ input, ctx }) => {
        const task = await db.getTaskById(input.taskId);
        if (!task || (task.createdBy !== ctx.user.id && task.ownerUserId !== ctx.user.id && ctx.user.role !== "admin")) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Tarefa não encontrada." });
        }
        const assessment = await db.ensureArcAssessment(input.taskId);
        if (!assessment) throw new TRPCError({ code: "NOT_FOUND", message: "Tarefa não encontrada." });
        return assessment;
      }),

    evaluateTask: protectedProcedure
      .input(z.object({ taskId: z.number().int().positive() }))
      .mutation(async ({ input, ctx }) => {
        const task = await db.getTaskById(input.taskId);
        if (!task || (task.createdBy !== ctx.user.id && task.ownerUserId !== ctx.user.id && ctx.user.role !== "admin")) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Tarefa não encontrada." });
        }
        const assessment = await db.evaluateTaskInShadow(input.taskId);
        if (!assessment) throw new TRPCError({ code: "NOT_FOUND", message: "Tarefa não encontrada." });
        return assessment;
      }),

    getAssessment: protectedProcedure
      .input(z.object({ taskId: z.number().int().positive() }))
      .query(async ({ input, ctx }) => {
        const assessment = await db.getArcAssessmentByTask(input.taskId, ctx.user.id, ctx.user.role === "admin");
        if (!assessment) throw new TRPCError({ code: "NOT_FOUND", message: "Avaliação não encontrada." });
        return { ...assessment, evidence: assessment.evidence.map(({ metadata: _metadata, ...item }) => item) };
      }),

    listAssessments: protectedProcedure
      .input(z.object({ taskId: z.number().int().positive(), limit: z.number().int().min(1).max(100).default(20) }))
      .query(async ({ input, ctx }) => {
        const assessments = await db.listArcAssessmentsByTask(input.taskId, ctx.user.id, ctx.user.role === "admin", input.limit);
        return assessments.map((assessment) => ({
          ...assessment,
          evidence: assessment.evidence.map(({ metadata: _metadata, ...item }) => item),
        }));
      }),

    listConfidenceSnapshots: protectedProcedure
      .input(z.object({ taskId: z.number().int().positive(), limit: z.number().int().min(1).max(100).default(30) }))
      .query(async ({ input, ctx }) => {
        return db.listArcConfidenceSnapshotsByTask(input.taskId, ctx.user.id, ctx.user.role === "admin", input.limit);
      }),
  }),

  // ============================================
  // STATS & LOOKUPS
  // ============================================
  stats: router({
    getDashboard: protectedProcedure.query(async ({ ctx }) => {
      return db.getDashboardStats(ctx.user.id);
    }),
  }),

  lookups: router({
    listAll: protectedProcedure.query(async () => {
      return db.getLookups();
    }),
  }),

  // ============================================
  // EXTERNAL AGENTS ENDPOINTS
  // ============================================
  externalAgents: router({
    listStaged: publicProcedure
      .input(z.object({ agentId: z.number().int().positive() }))
      .query(async ({ input }) => {
        return db.getStagedTasksByAgentId(
          input.agentId,
          await db.getTaskStatusIdByName("STAGED")
        );
      }),

    createQuestion: publicProcedure
      .input(z.object({
        taskId: z.number(),
        agentId: z.number(),
        content: z.string().min(1),
      }))
      .mutation(async ({ input }) => {
        return db.createMessage({
          taskId: input.taskId,
          senderId: input.agentId,
          typeId: 1,
          content: input.content,
        });
      }),

    getAnswers: publicProcedure
      .input(z.object({ parentMessageId: z.number() }))
      .query(async ({ input }) => {
        return db.getMessagesByParentId(input.parentMessageId);
      }),

    logActivity: publicProcedure
      .input(z.object({
        agentId: z.number(),
        taskId: z.number().optional(),
        eventTypeId: z.number(),
        details: z.string().optional(),
      }))
      .mutation(async ({ input }) => {
        return db.createActivityLog(input);
      }),
  }),
});

export type AppRouter = typeof appRouter;
