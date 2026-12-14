import { beforeEach, describe, expect, it, vi } from "vitest";

const dbMock = vi.hoisted(() => ({
  getManusCredentialsForAgent: vi.fn(),
  markAgentCredentialInvalid: vi.fn(),
  recordAgentCreditSyncError: vi.fn(),
  getAgentById: vi.fn(),
  getTaskById: vi.fn(),
  updateTaskExecution: vi.fn(),
  getAllTasksGlobal: vi.fn(),
  getAllAgentsGlobal: vi.fn(),
  updateAgentCredits: vi.fn(),
  getTaskStatusIdByName: vi.fn(),
  getTaskStatusNameById: vi.fn(),
  getTasksByParentId: vi.fn(),
  updateTaskStatus: vi.fn(),
  updateAgentStatus: vi.fn(),
  removeAgentFromEligibilityPool: vi.fn(),
  getOrCreateActivityEventType: vi.fn(),
  createActivityLog: vi.fn(),
  getMissionRootTaskId: vi.fn(),
  getMissionDocumentsForTask: vi.fn(),
  getMissionDocumentVersionForTask: vi.fn(),
  getAllMessageTypes: vi.fn(),
  createManusConversationMessage: vi.fn(),
  reconcileManusOutboundMessage: vi.fn(),
  createMissionDocumentWithVersion: vi.fn(),
  createMissionDocumentRevision: vi.fn(),
  createSystemChildTask: vi.fn(),
}));

vi.mock("./db", () => dbMock);
const storageMock = vi.hoisted(() => ({
  uploadTaskArtifact: vi.fn(),
  buildTaskArtifactStorageReference: vi.fn((input: any) => ({
    path: `users/${input.ownerId}/tasks/${input.taskId}/artifacts/manus_${input.sourceFileUid || "unknown"}_${input.sourceVersionUid || "unknown"}__${input.filename}`,
    filename: input.filename,
    contentHash: "fixture-hash",
  })),
}));
vi.mock("./controlPanelStorage", () => storageMock);

const actionPlanServiceMock = vi.hoisted(() => ({
  generateAndPersistMissionActionPlan: vi.fn(),
  validateAndPersistMissionActionPlan: vi.fn(),
}));
vi.mock("./actionPlanService", () => actionPlanServiceMock);

import {
  createManusTask,
  prepareManusTaskPayload,
  estimateManusPromptTokens,
  findNewAssistantReply,
  persistManusConversationMessages,
  persistManusTaskAttachments,
  resumeManusTask,
  sendManusMessage,
  stopManusTask,
  syncAgentCredits,
  syncAllAgentCredits,
  syncRunningManusTasks,
  syncDispatchedManusTasks,
  syncAwaitingChildTaskMissions,
  syncActiveManusConversations,
} from "./manusExecutionService";

async function runChildTaskMissionUpdate(childMissions: unknown) {
  const validBlueprint = [
    "## Objetivo operacional", "Produzir o resultado solicitado.",
    "## Escopo executável", "Executar somente o escopo aprovado.",
    "## Exclusões e premissas", "Não ampliar o escopo.",
    "## Etapas e unidades de trabalho", "S01: produzir e validar o entregável.",
    "## Dependências e paralelismo", "S01 é sequencial.",
    "## Perfil/capacidade do executor", "Agente executor com acesso autorizado.",
    "## Entradas e contexto autorizado", "TR validado e repositório indicado.",
    "## Restrições e riscos", "Não presumir permissões.",
    "## Critérios objetivos de aceite", "Entregável produzido e conferido.",
    "## Evidências exigidas", "Arquivo final anexado e documentos persistidos.",
    "## Validação e consolidação", "Verificar arquivo e documentos.",
    "## Contingência", "Registrar qualquer falha.",
    "## Bloqueios e gates pendentes", "BLOQUEIOS NÃO RESOLVIDOS: NENHUM",
  ].join("\n");
  const update = {
    child_missions: childMissions,
    documents: [
      { type: "CHECKPOINT", documentKey: "CHECKPOINT", title: "Checkpoint", state: "PUBLISHED", content: "Checkpoint inicial." },
      { type: "HANDOFF", documentKey: "HANDOFF-INITIAL", title: "Handoff inicial", state: "PUBLISHED", content: "Recebido." },
      { type: "BLUEPRINT", documentKey: "BLUEPRINT", title: "BP", state: "READY", content: validBlueprint },
      { type: "FR", documentKey: "FR", title: "FR", state: "PUBLISHED", content: "Relatório final." },
      { type: "FOR", documentKey: "FOR", title: "FOR", state: "PUBLISHED", content: "Registro operacional." },
      { type: "OR", documentKey: "OR-S01", title: "OR S01", state: "PUBLISHED", content: "Etapa concluída." },
      { type: "HANDOFF", documentKey: "HANDOFF-S01", title: "Handoff S01", state: "PUBLISHED", content: "Sem próxima etapa." },
    ],
    current_step_id: "S01",
    plan_step_ids: ["S01"],
    completed_step_ids: ["S01"],
    execution_complete: true,
  };

  dbMock.getAllTasksGlobal.mockResolvedValue([{
    id: 147,
    agentId: 7,
    manusTaskId: "fixture-manus-child-task",
    manusStatus: "running",
    createdBy: 5,
    ownerUserId: null,
    title: "Unidade filha fixture",
  }]);
  dbMock.getMissionRootTaskId.mockResolvedValue(51);
  vi.mocked(fetch)
    .mockResolvedValueOnce(new Response(JSON.stringify({
      ok: true,
      task: { status: "stopped", has_running_background_jobs: false },
    }), { status: 200 }))
    .mockResolvedValueOnce(new Response(JSON.stringify({
      ok: true,
      messages: [{
        id: "child-completion-message",
        type: "assistant_message",
        assistant_message: {
          content: "<SOFIA_MISSION_UPDATE>" + JSON.stringify(update) + "</SOFIA_MISSION_UPDATE>",
          attachments: [],
        },
      }],
      has_more: false,
    }), { status: 200 }));

  if (!Array.isArray(childMissions) || childMissions.length > 0) {
    vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({
      ok: true,
      data: { total_credits: 88 },
    }), { status: 200 }));
  }

  return syncRunningManusTasks();
}

function mockCreateManusTaskResponse(taskResponse: Record<string, unknown>) {
  vi.mocked(fetch)
    .mockResolvedValueOnce(new Response(JSON.stringify({
      ok: true, file: { id: "fixture-tr-file" }, upload_url: "https://upload.manus.test/fixture-tr",
    }), { status: 200 }))
    .mockResolvedValueOnce(new Response(null, { status: 200 }))
    .mockResolvedValueOnce(new Response(JSON.stringify({
      ok: true, file: { id: "fixture-tr-file", status: "uploaded" },
    }), { status: 200 }))
    .mockResolvedValueOnce(new Response(JSON.stringify(taskResponse), { status: 200 }));
}

describe("reconciliação da conclusão da missão raiz", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dbMock.getTaskStatusIdByName.mockResolvedValue(3);
    dbMock.updateTaskExecution.mockResolvedValue(undefined);
    dbMock.updateTaskStatus.mockResolvedValue(undefined);
    dbMock.updateAgentStatus.mockResolvedValue(undefined);
    dbMock.removeAgentFromEligibilityPool.mockResolvedValue(undefined);
    dbMock.getOrCreateActivityEventType.mockResolvedValue({ id: 88, name: "agent_execution_interrupted" });
    dbMock.createActivityLog.mockResolvedValue(undefined);
    dbMock.reconcileManusOutboundMessage.mockResolvedValue(false);
  });

  it("fecha a missão raiz somente quando todas as tarefas-filhas estão DONE", async () => {
    dbMock.getAllTasksGlobal.mockResolvedValue([{ id: 101, parentTaskId: null, statusId: 2, manusStatus: "awaiting_child_tasks" }]);
    dbMock.getTasksByParentId.mockResolvedValue([{ id: 102, statusId: 3 }, { id: 103, statusId: 3 }]);
    dbMock.getTaskStatusNameById.mockImplementation(async (id: number) => id === 2 ? "PROGRESS" : id === 3 ? "DONE" : "PAUSED");

    await expect(syncAwaitingChildTaskMissions()).resolves.toEqual([{ taskId: 101, completed: true }]);
    expect(dbMock.updateTaskExecution).toHaveBeenCalledWith(101, expect.objectContaining({
      manusStatus: "stopped",
      completedAt: expect.any(Date),
    }));
    expect(dbMock.updateTaskStatus).toHaveBeenCalledWith(101, 3);
  });

  it("mantém a missão raiz aberta enquanto existir filha não concluída", async () => {
    dbMock.getAllTasksGlobal.mockResolvedValue([{ id: 101, parentTaskId: null, statusId: 2, manusStatus: "awaiting_child_tasks" }]);
    dbMock.getTasksByParentId.mockResolvedValue([{ id: 102, statusId: 3 }, { id: 103, statusId: 4 }]);
    dbMock.getTaskStatusNameById.mockImplementation(async (id: number) => id === 2 ? "PROGRESS" : id === 3 ? "DONE" : "PAUSED");

    await expect(syncAwaitingChildTaskMissions()).resolves.toEqual([{ taskId: 101, completed: false }]);
    expect(dbMock.updateTaskExecution).not.toHaveBeenCalled();
    expect(dbMock.updateTaskStatus).not.toHaveBeenCalled();
  });
});

describe("syncDispatchedManusTasks", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    dbMock.getAllTasksGlobal.mockResolvedValue([
      { id: 11, agentId: 7, manusTaskId: "manus-awaiting-acceptance", manusStatus: "dispatched" },
      { id: 12, agentId: 8, manusTaskId: "manus-already-running", manusStatus: "running" },
      { id: 13, agentId: 9, manusTaskId: null, manusStatus: "dispatched" },
    ]);
    dbMock.getManusCredentialsForAgent.mockResolvedValue(null);
    dbMock.reconcileManusOutboundMessage.mockResolvedValue(false);
  });

  it("polls only submitted tasks that have an external Manus task ID", async () => {
    await expect(syncDispatchedManusTasks()).resolves.toEqual([]);

    expect(dbMock.getManusCredentialsForAgent).toHaveBeenCalledTimes(1);
    expect(dbMock.getManusCredentialsForAgent).toHaveBeenCalledWith(7);
  });
});

describe("manusExecutionService — fluxo controlado de execução", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dbMock.getManusCredentialsForAgent.mockResolvedValue({ manusToken: "fixture-token" });
    actionPlanServiceMock.generateAndPersistMissionActionPlan.mockResolvedValue({ generated: false, reason: "TR_OR_BLUEPRINT_NOT_READY" });
    actionPlanServiceMock.validateAndPersistMissionActionPlan.mockResolvedValue({ generated: true, documentId: 999, version: 1 });
    dbMock.getAgentById.mockResolvedValue({ id: 26, ownerId: 7360 });
    storageMock.uploadTaskArtifact.mockResolvedValue({
      path: "users/7360/tasks/63/artifacts/fixture__infografico.png",
      filename: "infografico.png",
      sizeBytes: 8,
      contentHash: "fixture-hash",
      alreadyExists: false,
    });
    dbMock.createMissionDocumentWithVersion.mockImplementation(async (input: any) => ({
      document: { id: 100 + String(input.documentKey).length, taskId: input.taskId, documentKey: input.documentKey, title: input.title, typeKey: input.typeKey },
      version: { id: 200 + String(input.documentKey).length, version: 1, state: input.version.state, authorType: input.version.authorType, createdAt: new Date(), publishedAt: input.version.publishedAt, sourceDocumentVersionId: input.version.sourceDocumentVersionId, changeSummary: input.version.changeSummary },
    }));
    dbMock.createMissionDocumentRevision.mockImplementation(async (input: any) => ({
      id: 300 + Number(input.documentId),
      version: 2,
      state: input.version.state,
      authorType: input.version.authorType,
      createdAt: new Date(),
      publishedAt: input.version.publishedAt,
      sourceDocumentVersionId: input.version.sourceDocumentVersionId,
      changeSummary: input.version.changeSummary,
    }));
    dbMock.getAllMessageTypes.mockResolvedValue([
      { id: 4, name: "Message" },
      { id: 6, name: "Reply" },
    ]);
    dbMock.createManusConversationMessage.mockImplementation(async (input: any) => ({ id: 900 + input.externalMessageId.length, ...input }));
    dbMock.updateTaskExecution.mockResolvedValue(undefined);
    dbMock.updateAgentCredits.mockResolvedValue(undefined);
    dbMock.reconcileManusOutboundMessage.mockResolvedValue(false);
    dbMock.updateTaskStatus.mockResolvedValue(undefined);
    dbMock.updateAgentStatus.mockResolvedValue(undefined);
    dbMock.removeAgentFromEligibilityPool.mockResolvedValue(undefined);
    dbMock.getOrCreateActivityEventType.mockResolvedValue({ id: 88, name: "agent_execution_interrupted" });
    dbMock.createActivityLog.mockResolvedValue(undefined);
    dbMock.getMissionRootTaskId.mockResolvedValue(101);
    dbMock.getTasksByParentId.mockResolvedValue([]);
    dbMock.getMissionDocumentsForTask.mockResolvedValue([{
      id: 1, taskId: 101, documentKey: "TR", typeKey: "TR",
      latestVersion: { id: 11, version: 1, state: "VALIDATED", sourceDocumentVersionId: null },
    }]);
    dbMock.getMissionDocumentVersionForTask.mockResolvedValue({
      document: { id: 1 }, version: { id: 11, version: 1, state: "VALIDATED", content: "TR fixture" },
    });
    dbMock.getTaskStatusIdByName.mockImplementation(async (name: string) => {
      if (name === "DONE") return 3;
      if (name === "PAUSED") return 4;
      if (name === "FAIL") return 5;
      return 2;
    });
    vi.stubGlobal("fetch", vi.fn());
  });


  it("baixa anexo Manus e o entrega ao Storage do proprietário/tarefa corretos", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response(Buffer.from("png-data"), {
      status: 200,
      headers: { "content-type": "image/png", "content-length": "8" },
    }));

    const result = await persistManusTaskAttachments({
      id: 63, agentId: 26, createdBy: 7360, ownerUserId: null, title: "Imagem do SCP",
    } as any, [{
      id: "message-1",
      type: "assistant_message",
      assistant_message: {
        content: "Infográfico gerado.",
        attachments: [{
          type: "image",
          filename: "infografico.png",
          content_type: "image/png",
          url: "https://private.manuscdn.com/files/signed-fixture",
          path: "/home/ubuntu/infografico.png",
          file_uid: "file-63",
          version_uid: "version-1",
        }],
      },
    }]);

    expect(result).toEqual({ complete: true, persisted: 1, skipped: 0, errors: [] });
    expect(storageMock.uploadTaskArtifact).toHaveBeenCalledWith(expect.objectContaining({
      ownerId: 7360,
      taskId: 63,
      filename: "infografico.png",
      contentType: "image/png",
      sourceFileUid: "file-63",
      sourceVersionUid: "version-1",
      sourceMessageId: "message-1",
      sourcePath: "/home/ubuntu/infografico.png",
      data: expect.any(Buffer),
    }));
  });

  it("persiste anexos de agente atribuído mesmo quando o proprietário do agente difere do criador da missão", async () => {
    dbMock.getAgentById.mockResolvedValueOnce({ id: 26, ownerId: 152 });
    vi.mocked(fetch).mockResolvedValueOnce(new Response(Buffer.from("report-data"), {
      status: 200,
      headers: { "content-type": "application/pdf", "content-length": "11" },
    }));

    const result = await persistManusTaskAttachments({
      id: 155, agentId: 26, createdBy: 9365, ownerUserId: null, title: "Auditoria Geral do Histórico Operacional",
    } as any, [{
      id: "message-155",
      type: "assistant_message",
      assistant_message: {
        attachments: [{
          filename: "relatorio.pdf",
          content_type: "application/pdf",
          url: "https://private.manuscdn.com/files/signed-fixture",
          file_uid: "mission-155-report",
          version_uid: "version-1",
        }],
      },
    }]);

    expect(result).toEqual({ complete: true, persisted: 1, skipped: 0, errors: [] });
    expect(storageMock.uploadTaskArtifact).toHaveBeenCalledWith(expect.objectContaining({
      ownerId: 9365,
      taskId: 155,
      filename: "relatorio.pdf",
      data: expect.any(Buffer),
    }));
  });

  it("não usa GitHub quando a persistência no Storage falha", async () => {
    storageMock.uploadTaskArtifact.mockRejectedValueOnce(new Error("bucket indisponível"));
    vi.mocked(fetch).mockResolvedValueOnce(new Response(Buffer.from("png-data"), {
      status: 200,
      headers: { "content-type": "image/png", "content-length": "8" },
    }));

    const result = await persistManusTaskAttachments({
      id: 63, agentId: 26, createdBy: 7360, ownerUserId: null, title: "Imagem do SCP",
    } as any, [{
      id: "message-storage-failure",
      type: "assistant_message",
      assistant_message: {
        attachments: [{
          filename: "infografico.png",
          content_type: "image/png",
          url: "https://private.manuscdn.com/files/signed-fixture",
          file_uid: "file-63",
          version_uid: "version-1",
        }],
      },
    }]);

    expect(result.complete).toBe(false);
    expect(result.persisted).toBe(0);
    expect(result.errors[0]).toContain("bucket indisponível");
  });

  it("não considera concluída uma missão com entregável em arquivo sem anexo Manus", async () => {
    dbMock.getMissionDocumentsForTask.mockResolvedValueOnce([{
      id: 1, taskId: 101, documentKey: "TR", typeKey: "TR",
      latestVersion: { id: 11, version: 1, state: "VALIDATED" },
    }]);
    dbMock.getMissionDocumentVersionForTask.mockResolvedValueOnce({
      document: { id: 1 },
      version: { id: 11, version: 1, state: "VALIDATED", content: "Produzir um infográfico PNG." },
    });

    const result = await persistManusTaskAttachments({
      id: 63, agentId: 26, createdBy: 7360, ownerUserId: null, title: "Imagem do SCP",
    } as any, []);

    expect(result).toMatchObject({ complete: false, persisted: 0, skipped: 0 });
    expect(result.errors[0]).toContain("TR vigente exige um entregável em arquivo");
  });

  it("rejeita URL de anexo fora do domínio de download Manus", async () => {
    const result = await persistManusTaskAttachments({
      id: 63, agentId: 26, createdBy: 7360, ownerUserId: null, title: "Imagem do SCP",
    } as any, [{
      id: "message-2",
      type: "assistant_message",
      assistant_message: {
        attachments: [{
          filename: "payload.png",
          url: "https://example.com/payload.png",
          file_uid: "file-bad",
          version_uid: "v1",
        }],
      },
    }]);

    expect(result.complete).toBe(false);
    expect(result.errors[0]).toContain("origem HTTPS não reconhecida");
    expect(storageMock.uploadTaskArtifact).not.toHaveBeenCalled();
  });

  it("lê total_credits no nível superior da resposta atual da Manus", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({
      ok: true,
      total_credits: 137,
      max_refresh_credits: 100,
      refresh_credits: 20,
      refresh_interval: 3600,
      request_id: "fixture-request",
    }), { status: 200 }));

    await expect(syncAgentCredits(7)).resolves.toBe(137);
    expect(dbMock.updateAgentCredits).toHaveBeenCalledWith(7, 137);
  });

  it("não repete chamadas Manus para credenciais marcadas como inválidas e continua sincronizando agentes válidos", async () => {
    dbMock.getAllAgentsGlobal.mockResolvedValue([
      { id: 19, connectionStatus: "invalid_credential" },
      { id: 23, connectionStatus: "configured" },
    ]);
    vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({
      ok: true,
      total_credits: 300,
      request_id: "fixture-valid-agent-credit-sync",
    }), { status: 200 }));

    await expect(syncAllAgentCredits()).resolves.toEqual([
      { agentId: 19, ok: true, skipped: true, reason: "invalid_credential" },
      { agentId: 23, ok: true, creditsRemaining: 300 },
    ]);

    expect(dbMock.getManusCredentialsForAgent).toHaveBeenCalledTimes(1);
    expect(dbMock.getManusCredentialsForAgent).toHaveBeenCalledWith(23);
    expect(dbMock.updateAgentCredits).toHaveBeenCalledWith(23, 300);
    expect(dbMock.markAgentCredentialInvalid).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("cria execução Manus mockada e persiste o ID/status local", async () => {
    mockCreateManusTaskResponse({ ok: true, task_id: "fixture-manus-1" });

    const result = await createManusTask({
      id: 101,
      agentId: 7,
      title: "Missão fixture",
      description: "Executar somente em ambiente controlado.",
      createdBy: 5,
    } as any);

    expect(result).toEqual({ manusTaskId: "fixture-manus-1", status: "dispatched" });
    const requestBody = JSON.parse(String(vi.mocked(fetch).mock.calls[3][1]?.body));
    const missionPrompt = requestBody.message.content[0].text as string;
    expect(missionPrompt).toContain('"missionKind":"NOVA MISSÃO"');
    expect(missionPrompt).toContain('"existingOperationalArtifactTypes":[]');
    expect(missionPrompt).toContain('"frPresent":false');
    expect(missionPrompt).toContain('DOCS:\n[{"type":"TR","key":"TR"');
    expect(missionPrompt).not.toContain('"type":"FR"');
    expect(missionPrompt).toContain('"initialProtocolMissing":["CHECKPOINT","HANDOFF","BLUEPRINT","FR","FOR","ACTION_PLAN"]');
    const initialOrder = ["CHECKPOINT, HANDOFF-INITIAL", "BP READY vinculado ao TR, ACTION_PLAN", "FR DRAFT vinculado ao TR", "FOR DRAFT"];
    const positions = initialOrder.map((marker) => missionPrompt.indexOf(marker));
    expect(positions.every((position) => position >= 0)).toBe(true);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    const requiredBlueprintHeadings = [
      "Objetivo operacional",
      "Escopo executável",
      "Exclusões e premissas",
      "Etapas e unidades de trabalho",
      "Dependências e paralelismo",
      "Perfil/capacidade do executor",
      "Entradas e contexto autorizado",
      "Restrições e riscos",
      "Critérios objetivos de aceite",
      "Evidências exigidas",
      "Validação e consolidação",
      "Contingência",
      "Bloqueios e gates pendentes",
    ];
    expect(requiredBlueprintHeadings.every((heading) => missionPrompt.includes(heading))).toBe(true);
    expect(fetch).toHaveBeenCalledWith(
      "https://api.manus.ai/v2/task.create",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({ "x-manus-api-key": "fixture-token" }),
      }),
    );
    expect(dbMock.updateTaskExecution).toHaveBeenCalledWith(101, {
      manusTaskId: "fixture-manus-1",
      manusStatus: "dispatched",
    });
  });

  it("mantém o prompt abaixo do orçamento seguro e não duplica a solicitação original", async () => {
    const prepared = await prepareManusTaskPayload({
      id: 101,
      title: "Missão fixture",
      description: "DESCRIÇÃO DUPLICADA QUE NÃO DEVE SER ENVIADA",
      createdBy: 5,
    } as any);

    const prompt = prepared.text;
    expect(estimateManusPromptTokens(prompt)).toBeLessThanOrEqual(4600);
    expect(prompt).toContain("TR validado e integral da missão principal está anexado");
    expect(prompt).not.toContain("DESCRIÇÃO DUPLICADA");
    expect(prompt).toContain("CHECKLIST:");
  });

  it("mantém o TR integral da TAREFA 100 dentro do orçamento de pré-despacho", async () => {
    dbMock.getMissionDocumentsForTask.mockResolvedValueOnce([
      {
        id: 109, documentKey: "ORIGINAL_REQUEST", typeKey: "ORIGINAL_REQUEST",
        latestVersion: { id: 1601, version: 1, state: "PUBLISHED" },
      },
      {
        id: 110, documentKey: "TR", typeKey: "TR",
        latestVersion: { id: 1603, version: 2, state: "VALIDATED", sourceDocumentVersionId: null },
      },
    ]);
    dbMock.getMissionDocumentVersionForTask.mockResolvedValueOnce({
      document: { id: 110 },
      version: { id: 1603, version: 2, state: "VALIDATED", content: "T".repeat(9213) },
    });

    const prepared = await prepareManusTaskPayload({
      id: 100,
      title: "Inventário geral de missões e tarefas do SCP",
      description: "A descrição original não deve ser repetida.",
      createdBy: 1425,
    } as any);
    const prompt = prepared.text;

    expect(prepared.attachments).toHaveLength(1);
    expect(prepared.attachments[0].content).toBe("T".repeat(9213));
    expect(prompt).not.toContain("A descrição original não deve ser repetida.");
    expect(prompt.length).toBeLessThanOrEqual(11500);
    expect(estimateManusPromptTokens(prompt)).toBeLessThanOrEqual(4600);
  });

  it("preserva o TR integral como anexo sem consumir o orçamento de texto", async () => {
    dbMock.getMissionDocumentVersionForTask.mockResolvedValueOnce({
      document: { id: 1 },
      version: { id: 11, version: 1, state: "VALIDATED", content: "TR ".repeat(10000) },
    });

    const prepared = await prepareManusTaskPayload({
      id: 101, title: "TR extenso", createdBy: 5,
    } as any);

    expect(prepared.attachments).toHaveLength(1);
    expect(prepared.attachments[0].content).toBe("TR ".repeat(10000));
    expect(estimateManusPromptTokens(prepared.text)).toBeLessThanOrEqual(4600);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("classifica como continuidade quando já existe checkpoint, mesmo sem Blueprint", async () => {
    dbMock.getMissionDocumentsForTask.mockResolvedValueOnce([
      { id: 1, taskId: 101, documentKey: "TR", typeKey: "TR", latestVersion: { id: 11, version: 1, state: "VALIDATED", sourceDocumentVersionId: null } },
      { id: 2, taskId: 101, documentKey: "CHECKPOINT", typeKey: "CHECKPOINT", latestVersion: { id: 12, version: 1, state: "PUBLISHED", sourceDocumentVersionId: null } },
    ]);
    mockCreateManusTaskResponse({ ok: true, task_id: "fixture-manus-continuation" });

    await createManusTask({
      id: 101, agentId: 7, title: "Missão em continuidade", description: "Retomar do checkpoint.", createdBy: 5,
    } as any);

    const requestBody = JSON.parse(String(vi.mocked(fetch).mock.calls[3][1]?.body));
    const missionPrompt = requestBody.message.content[0].text as string;
    expect(missionPrompt).toContain('"missionKind":"CONTINUIDADE"');
    expect(missionPrompt).toContain('"checkpointPresent":true');
    expect(missionPrompt).toContain('"bpPresent":false');
  });

  it("trata FR já existente como sinal de continuidade, sem confundi-lo com missão nova", async () => {
    dbMock.getMissionDocumentsForTask.mockResolvedValueOnce([
      {
        id: 1, taskId: 101, documentKey: "TR", typeKey: "TR",
        latestVersion: { id: 11, version: 1, state: "VALIDATED", sourceDocumentVersionId: null },
      },
      {
        id: 2, taskId: 101, documentKey: "FR", typeKey: "FR",
        latestVersion: { id: 12, version: 1, state: "DRAFT", sourceDocumentVersionId: 11 },
      },
    ]);
    mockCreateManusTaskResponse({ ok: true, task_id: "fixture-manus-fr-continuation" });

    await createManusTask({
      id: 101, agentId: 7, title: "Missão com FR existente", description: "Retomar conforme protocolo.",
      createdBy: 5,
    } as any);

    const requestBody = JSON.parse(String(vi.mocked(fetch).mock.calls[3][1]?.body));
    const missionPrompt = requestBody.message.content[0].text as string;
    expect(missionPrompt).toContain('"missionKind":"CONTINUIDADE"');
    expect(missionPrompt).toContain('"frPresent":true');
    expect(missionPrompt).toContain('"existingOperationalArtifactTypes":["FR"]');
  });

  it("ignora FR draft automático da SOFIA no inventário, mas mantém FR de agente como continuidade", async () => {
    dbMock.getMissionDocumentsForTask.mockResolvedValueOnce([
      {
        id: 1, taskId: 101, documentKey: "TR", typeKey: "TR",
        latestVersion: { id: 11, version: 1, state: "VALIDATED", authorType: "SOFIA", sourceDocumentVersionId: null },
      },
      {
        id: 2, taskId: 101, documentKey: "FR", typeKey: "FR",
        latestVersion: { id: 12, version: 1, state: "draft", authorType: "SOFIA", sourceDocumentVersionId: 11 },
      },
    ]);
    mockCreateManusTaskResponse({ ok: true, task_id: "fixture-manus-system-fr-ignored" });

    await createManusTask({
      id: 101, agentId: 7, title: "Missão com FR automático legado", description: "Iniciar como missão nova.",
      createdBy: 5,
    } as any);

    const requestBody = JSON.parse(String(vi.mocked(fetch).mock.calls[3][1]?.body));
    const missionPrompt = requestBody.message.content[0].text as string;
    expect(missionPrompt).toContain('"missionKind":"NOVA MISSÃO"');
    expect(missionPrompt).toContain('"existingOperationalArtifactTypes":[]');
    expect(missionPrompt).toContain('"frPresent":false');
    expect(missionPrompt).not.toContain('"type":"FR"');
    expect(missionPrompt).toContain('"initialProtocolMissing":["CHECKPOINT","HANDOFF","BLUEPRINT","FR","FOR","ACTION_PLAN"]');
  });

  it("só confirma pausa após task.stop e task.detail reportarem stopped sem jobs em background", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, task: { status: "running" } }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, request_id: "stop-1" }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        ok: true,
        task: { status: "stopped", has_running_background_jobs: false },
      }), { status: 200 }));

    const result = await stopManusTask({
      id: 110,
      agentId: 7,
      manusTaskId: "fixture-manus-pause",
    } as any);

    expect(result).toEqual({ status: "stopped", hasRunningBackgroundJobs: false });
    expect(fetch).toHaveBeenNthCalledWith(2,
      "https://api.manus.ai/v2/task.stop",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ task_id: "fixture-manus-pause" }),
      }),
    );
  });

  it("não considera pausada uma tarefa stopped com jobs em background ativos", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, task: { status: "running" } }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        ok: true,
        task: { status: "stopped", has_running_background_jobs: true },
      }), { status: 200 }));

    await expect(stopManusTask({
      id: 111,
      agentId: 7,
      manusTaskId: "fixture-manus-background",
    } as any)).resolves.toEqual({ status: "stopped", hasRunningBackgroundJobs: true });
  });

  it("mantém manual_pause_pending enquanto a Manus reportar jobs em background", async () => {
    dbMock.getAllTasksGlobal.mockResolvedValue([{
      id: 112,
      agentId: 7,
      manusTaskId: "fixture-manus-pending",
      manusStatus: "manual_pause_pending",
    }]);
    vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({
      ok: true,
      task: { status: "stopped", has_running_background_jobs: true },
    }), { status: 200 }));

    const result = await syncRunningManusTasks();

    expect(result).toEqual([{ taskId: 112, manusStatus: "manual_pause_pending", creditsUsed: null }]);
    expect(dbMock.updateTaskExecution).toHaveBeenCalledWith(112, expect.objectContaining({
      manusStatus: "manual_pause_pending",
      completedAt: null,
    }));
    expect(dbMock.updateTaskStatus).not.toHaveBeenCalled();
  });

  it("finaliza manual_pause_pending como PAUSED quando não há jobs em background", async () => {
    dbMock.getAllTasksGlobal.mockResolvedValue([{
      id: 113,
      agentId: 7,
      manusTaskId: "fixture-manus-paused",
      manusStatus: "manual_pause_pending",
    }]);
    vi.mocked(fetch)
      .mockResolvedValueOnce(new Response(JSON.stringify({
        ok: true,
        task: { status: "stopped", has_running_background_jobs: false },
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, messages: [], has_more: false }), { status: 200 }));

    const result = await syncRunningManusTasks();

    expect(result).toEqual([{ taskId: 113, manusStatus: "stopped", creditsUsed: null }]);
    expect(dbMock.updateTaskStatus).toHaveBeenCalledWith(113, 4);
    expect(dbMock.updateTaskExecution).toHaveBeenCalledWith(113, expect.objectContaining({
      manusStatus: "stopped",
      completedAt: null,
    }));
  });

  it("retoma tarefa stopped sem jobs em background e confirma running", async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(new Response(JSON.stringify({
        ok: true,
        task: { status: "stopped", has_running_background_jobs: false },
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, request_id: "resume-1" }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        ok: true,
        task: { status: "running", has_running_background_jobs: false },
      }), { status: 200 }));

    const result = await resumeManusTask({
      id: 114,
      agentId: 7,
      manusTaskId: "fixture-manus-resume",
    } as any);

    expect(result).toEqual({ resumed: true, status: "running" });
    expect(fetch).toHaveBeenNthCalledWith(2,
      "https://api.manus.ai/v2/task.sendMessage",
      expect.objectContaining({
        method: "POST",
        body: expect.stringContaining("Retome a execução desta tarefa"),
      }),
    );
  });

  it("bloqueia retomada enquanto há jobs em background", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({
      ok: true,
      task: { status: "stopped", has_running_background_jobs: true },
    }), { status: 200 }));

    await expect(resumeManusTask({
      id: 115,
      agentId: 7,
      manusTaskId: "fixture-manus-resume-background",
    } as any)).rejects.toThrow("processos em segundo plano");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("captura anexos antes de classificar como FAIL uma retomada que terminou em erro", async () => {
    dbMock.getAllTasksGlobal.mockResolvedValue([{
      id: 117,
      agentId: 7,
      manusTaskId: "fixture-manus-resume-error",
      manusStatus: "manual_resume_pending",
      createdBy: 7360,
      ownerUserId: null,
    }]);
    vi.mocked(fetch)
      .mockResolvedValueOnce(new Response(JSON.stringify({
        ok: true,
        task: { status: "error", has_running_background_jobs: false, credit_usage: 4 },
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        ok: true,
        messages: [{
          id: "resume-error-message",
          type: "assistant_message",
          assistant_message: {
            content: "Arquivo gerado antes da falha.",
            attachments: [{
              filename: "resultado.txt",
              content_type: "text/plain",
              url: "https://private.manuscdn.com/files/resume-error",
              file_uid: "resume-error-file",
              version_uid: "v1",
            }],
          },
        }],
        has_more: false,
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(Buffer.from("resultado"), {
        status: 200,
        headers: { "content-length": "9", "content-type": "text/plain" },
      }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, data: { total_credits: 0 } }), { status: 200 }));

    const result = await syncRunningManusTasks();

    expect(storageMock.uploadTaskArtifact).toHaveBeenCalledWith(expect.objectContaining({
      taskId: 117,
      filename: "resultado.txt",
      sourceFileUid: "resume-error-file",
    }));
    expect(result).toEqual([expect.objectContaining({ taskId: 117, manusStatus: "waiting_credit" })]);
    expect(dbMock.updateTaskExecution).not.toHaveBeenCalledWith(117, expect.objectContaining({ manusStatus: "error" }));
  });

  it("reconcilia manual_resume_pending para PROGRESS quando a Manus confirma running", async () => {
    dbMock.getAllTasksGlobal.mockResolvedValue([{
      id: 116,
      agentId: 7,
      manusTaskId: "fixture-manus-resume-pending",
      manusStatus: "manual_resume_pending",
    }]);
    vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({
      ok: true,
      task: { status: "running" },
    }), { status: 200 }));

    const result = await syncRunningManusTasks();

    expect(result).toEqual([{ taskId: 116, manusStatus: "running", creditsUsed: null }]);
    expect(dbMock.updateTaskExecution).toHaveBeenCalledWith(116, expect.objectContaining({
      manusStatus: "running",
      completedAt: null,
    }));
    expect(dbMock.updateTaskStatus).toHaveBeenCalledWith(116, 2);
  });

  it("aceita child_missions vazio em tarefa filha e permite concluir o próprio trabalho", async () => {
    const result = await runChildTaskMissionUpdate([]);

    expect(result).toEqual([{ taskId: 147, manusStatus: "stopped", creditsUsed: null }]);
    expect(dbMock.updateTaskStatus).toHaveBeenCalledWith(147, 3);
    expect(dbMock.updateTaskExecution).toHaveBeenCalledWith(147, expect.objectContaining({
      manusStatus: "stopped",
      completedAt: expect.any(Date),
    }));
    expect(dbMock.createSystemChildTask).not.toHaveBeenCalled();
    expect(dbMock.updateAgentCredits).not.toHaveBeenCalled();
  });

  it("rejeita solicitação não vazia de missão filha emitida por uma tarefa filha", async () => {
    const result = await runChildTaskMissionUpdate([{ key: "NESTED", title: "Filha", description: "Não permitida." }]);

    expect(result).toEqual([{ taskId: 147, manusStatus: "execution_interrupted", creditsUsed: null }]);
    expect(dbMock.createSystemChildTask).not.toHaveBeenCalled();
    expect(dbMock.updateTaskStatus).toHaveBeenCalledWith(147, 4);
  });

  it.each([
    ["array acima do limite", Array.from({ length: 11 }, (_, index) => ({
      key: `CHILD_${index}`, title: "Filha", description: "Solicitação fora do limite.",
    }))],
    ["valor que não é array", { key: "INVALID", title: "Filha", description: "Formato inválido." }],
  ])("rejeita child_missions inválido em tarefa filha: %s", async (_label, childMissions) => {
    const result = await runChildTaskMissionUpdate(childMissions);

    expect(result).toEqual([{ taskId: 147, manusStatus: "execution_interrupted", creditsUsed: null }]);
    expect(dbMock.createSystemChildTask).not.toHaveBeenCalled();
    expect(dbMock.updateTaskStatus).toHaveBeenCalledWith(147, 4);
  });

  it("conclui a missão quando o protocolo e o artefato estão persistidos", async () => {
    const validBlueprint = [
      "## Objetivo operacional", "Produzir o resultado solicitado.",
      "## Escopo executável", "Executar somente o escopo aprovado.",
      "## Exclusões e premissas", "Não ampliar o escopo.",
      "## Etapas e unidades de trabalho", "S01: produzir e validar o entregável.",
      "## Dependências e paralelismo", "S01 é sequencial.",
      "## Perfil/capacidade do executor", "Agente executor com acesso autorizado.",
      "## Entradas e contexto autorizado", "TR validado e repositório indicado.",
      "## Restrições e riscos", "Não presumir permissões.",
      "## Critérios objetivos de aceite", "Entregável produzido e conferido.",
      "## Evidências exigidas", "Arquivo final anexado e documentos persistidos.",
      "## Validação e consolidação", "Verificar arquivo e documentos.",
      "## Contingência", "Registrar qualquer falha.",
      "## Bloqueios e gates pendentes", "BLOQUEIOS NÃO RESOLVIDOS: NENHUM",
    ].join("\n");
    const update = {
      documents: [
        { type: "CHECKPOINT", documentKey: "CHECKPOINT", title: "Checkpoint", state: "PUBLISHED", content: "Checkpoint inicial." },
        { type: "HANDOFF", documentKey: "HANDOFF-INITIAL", title: "Handoff inicial", state: "PUBLISHED", content: "Recebido." },
        { type: "BLUEPRINT", documentKey: "BLUEPRINT", title: "BP", state: "READY", content: validBlueprint },
        { type: "ACTION_PLAN", documentKey: "ACTION_PLAN", title: "ACTION_PLAN", state: "APPROVED", content: JSON.stringify({
          schemaVersion: 1,
          objective: "Concluir a missão fixture.",
          expectedOutcome: "Entregável validado.",
          tasks: [{ id: "T01", title: "Executar etapa", description: "Executar S01.", dependsOn: [], proposedAgentId: null, agentRationale: "Despacho automático.", estimatedCredits: null, creditEstimateBasis: "Sem modelo de custo.", acceptanceCriteria: "Entregável conferido.", risks: [], reversibility: "Reversível." }],
          globalRisks: [],
          reversibility: "Reversível.",
          approvalRequired: false,
          approvalReason: "Autorização herdada do TR validado.",
        }) },
        { type: "FR", documentKey: "FR", title: "FR", state: "PUBLISHED", content: "Relatório final." },
        { type: "FOR", documentKey: "FOR", title: "FOR", state: "PUBLISHED", content: "Registro operacional." },
        { type: "OR", documentKey: "OR-S01", title: "OR S01", state: "PUBLISHED", content: "Etapa concluída." },
        { type: "HANDOFF", documentKey: "HANDOFF-S01", title: "Handoff S01", state: "PUBLISHED", content: "Sem próxima etapa." },
      ],
      current_step_id: "S01",
      plan_step_ids: ["S01"],
      completed_step_ids: ["S01"],
      execution_complete: true,
    };
    dbMock.getAllTasksGlobal.mockResolvedValue([{
      id: 101, agentId: 7, manusTaskId: "fixture-manus-complete",
      manusStatus: "running", createdBy: 5, ownerUserId: null, title: "Missão fixture",
    }]);
    dbMock.getMissionDocumentsForTask
      .mockResolvedValueOnce([{
        id: 1, taskId: 101, documentKey: "TR", typeKey: "TR",
        latestVersion: { id: 11, version: 1, state: "VALIDATED", sourceDocumentVersionId: null },
      }])
      .mockResolvedValueOnce([
        { id: 1, taskId: 101, documentKey: "TR", typeKey: "TR", latestVersion: { id: 11, version: 1, state: "VALIDATED", sourceDocumentVersionId: null } },
        { id: 110, taskId: 101, documentKey: "CHECKPOINT", typeKey: "CHECKPOINT", latestVersion: { id: 210, version: 1, state: "PUBLISHED" } },
        { id: 115, taskId: 101, documentKey: "HANDOFF-INITIAL", typeKey: "HANDOFF", latestVersion: { id: 215, version: 1, state: "PUBLISHED" } },
        { id: 109, taskId: 101, documentKey: "BLUEPRINT", typeKey: "BLUEPRINT", latestVersion: { id: 209, version: 1, state: "READY", sourceDocumentVersionId: 11 } },
        { id: 12, taskId: 101, documentKey: "ACTION_PLAN", typeKey: "ACTION_PLAN", latestVersion: { id: 999, version: 1, state: "APPROVED", sourceDocumentVersionId: 209 } },
        { id: 102, taskId: 101, documentKey: "FR", typeKey: "FR", latestVersion: { id: 202, version: 1, state: "PUBLISHED", sourceDocumentVersionId: 11 } },
        { id: 103, taskId: 101, documentKey: "FOR", typeKey: "FOR", latestVersion: { id: 203, version: 1, state: "PUBLISHED" } },
        { id: 106, taskId: 101, documentKey: "OR-S01", typeKey: "OR", latestVersion: { id: 206, version: 1, state: "PUBLISHED" } },
        { id: 111, taskId: 101, documentKey: "HANDOFF-S01", typeKey: "HANDOFF", latestVersion: { id: 211, version: 1, state: "PUBLISHED" } },
      ]);
    vi.mocked(fetch)
      .mockResolvedValueOnce(new Response(JSON.stringify({
        ok: true, task: { status: "stopped", has_running_background_jobs: false },
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        ok: true,
        messages: [{
          id: "completion-message",
          type: "assistant_message",
          assistant_message: {
            content: "<SOFIA_MISSION_UPDATE>" + JSON.stringify(update) + "</SOFIA_MISSION_UPDATE>",
            attachments: [],
          },
        }],
        has_more: false,
      }), { status: 200 }));

    const result = await syncRunningManusTasks();

    expect(result).toEqual([{ taskId: 101, manusStatus: "stopped", creditsUsed: null }]);
    expect(dbMock.updateTaskStatus).toHaveBeenCalledWith(101, 3);
    expect(dbMock.updateTaskExecution).toHaveBeenCalledWith(101, expect.objectContaining({
      manusStatus: "stopped",
      completedAt: expect.any(Date),
    }));
  });

  it("não marca DONE apenas porque Manus parou sem concluir e persistir o protocolo", async () => {
    dbMock.getAllTasksGlobal.mockResolvedValue([{
      id: 101,
      agentId: 7,
      manusTaskId: "fixture-manus-1",
      manusStatus: "running",
      createdBy: 5,
    }]);
    vi.mocked(fetch)
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, task: { status: "stopped", has_running_background_jobs: false, credit_usage: 12 } }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        ok: true,
        messages: [{
          id: "plain-assistant-message-101",
          type: "assistant_message",
          assistant_message: { content: "A Manus analisou o escopo, identificou um bloqueio e interrompeu a execução." },
        }],
      }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, data: { total_credits: 88 } }), { status: 200 }));

    const result = await syncRunningManusTasks();

    expect(dbMock.createManusConversationMessage).toHaveBeenCalledWith(expect.objectContaining({
      taskId: 101,
      senderId: 5,
      typeId: 6,
      isAssistant: true,
      externalMessageId: "plain-assistant-message-101",
      content: "A Manus analisou o escopo, identificou um bloqueio e interrompeu a execução.",
    }));
    expect(dbMock.createMissionDocumentWithVersion).not.toHaveBeenCalledWith(expect.objectContaining({
      typeKey: "OR",
      documentKey: expect.stringMatching(/^OR-MANUS-/),
    }));
    expect(result).toEqual([{ taskId: 101, manusStatus: "execution_interrupted", creditsUsed: 12 }]);
    expect(dbMock.updateAgentCredits).toHaveBeenCalledWith(7, 88);
    expect(dbMock.updateAgentStatus).not.toHaveBeenCalled();
    expect(dbMock.removeAgentFromEligibilityPool).toHaveBeenCalledWith(7);
    expect(dbMock.createActivityLog).toHaveBeenCalledWith(expect.objectContaining({
      agentId: 7,
      taskId: 101,
      details: expect.stringContaining("saldo positivo"),
    }));
    expect(dbMock.updateTaskExecution).toHaveBeenCalledWith(101, expect.objectContaining({
      manusStatus: "execution_interrupted",
      creditsUsed: 12,
      completedAt: null,
    }));
    expect(dbMock.updateTaskStatus).toHaveBeenCalledWith(101, 4);
  });

  it("converte stopped sem créditos em waiting_credit/PAUSED, sem concluir a missão", async () => {
    dbMock.getAllTasksGlobal.mockResolvedValue([{
      id: 102,
      agentId: 7,
      manusTaskId: "fixture-manus-2",
      manusStatus: "running",
      createdBy: 5,
    }]);
    vi.mocked(fetch)
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, task: { status: "stopped", has_running_background_jobs: false, credit_usage: 20 } }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, messages: [] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, data: { total_credits: 0 } }), { status: 200 }));

    const result = await syncRunningManusTasks();

    expect(result).toEqual([{ taskId: 102, manusStatus: "waiting_credit", creditsUsed: 20 }]);
    expect(dbMock.updateTaskExecution).toHaveBeenCalledWith(102, expect.objectContaining({
      manusStatus: "waiting_credit",
      creditsUsed: 20,
      completedAt: null,
    }));
    expect(dbMock.updateTaskStatus).toHaveBeenCalledWith(102, 4);
  });

  it("classifica esgotamento explícito de créditos mesmo quando o saldo local/API está desatualizado e positivo", async () => {
    dbMock.getAllTasksGlobal.mockResolvedValue([{
      id: 104,
      agentId: 7,
      manusTaskId: "fixture-manus-credit-error",
      manusStatus: "running",
      createdBy: 5,
    }]);
    const requestedUrls: string[] = [];
    vi.mocked(fetch).mockImplementation(async (input) => {
      const url = String(input);
      requestedUrls.push(url);
      if (url.includes("/task.detail")) {
        return new Response(JSON.stringify({
          ok: true,
          task: { status: "error", has_running_background_jobs: false, credit_usage: 18 },
        }), { status: 200 });
      }
      if (url.includes("/task.listMessages")) {
        return new Response(JSON.stringify({
          ok: true,
          messages: [{
            id: "credit-error-message",
            type: "error_message",
            error_message: { content: "You don't have enough credits" },
          }],
        }), { status: 200 });
      }
      if (url.includes("/usage.availableCredits")) {
        return new Response(JSON.stringify({ ok: true, total_credits: 64 }), { status: 200 });
      }
      throw new Error(`Unexpected Manus request in credit exhaustion test: ${url}`);
    });

    const result = await syncRunningManusTasks();

    expect(result).toEqual([{ taskId: 104, manusStatus: "waiting_credit", creditsUsed: 18 }]);
    expect(dbMock.updateTaskExecution).toHaveBeenCalledWith(104, expect.objectContaining({
      manusStatus: "waiting_credit",
      completedAt: null,
    }));
    expect(dbMock.updateTaskStatus).toHaveBeenCalledWith(104, 4);
    expect(dbMock.updateAgentCredits).toHaveBeenCalledWith(7, 0);
    expect(dbMock.removeAgentFromEligibilityPool).toHaveBeenCalledWith(7);
    expect(requestedUrls.some((url) => url.includes("/usage.availableCredits"))).toBe(false);
  });

  it("persiste mensagens de entrada e respostas Manus no Message Manager, sem duplicar eventos", async () => {
    const task = { id: 64, createdBy: 7360, agentId: 26, manusTaskId: "manus-conversation-64" } as any;
    const events = [
      { id: "evt-tool-1", type: "tool_used", timestamp: 1764374402500, tool_used: { tool: "browser.search", brief: "Pesquisou fontes oficiais." } },
      { id: "evt-status-1", type: "status_update", timestamp: 1764374402200, status_update: { agent_status: "running", brief: "Executando a etapa de validação." } },
      { id: "evt-assistant-2", type: "assistant_message", timestamp: 1764374402000, assistant_message: { content: "Segunda resposta." } },
      { id: "evt-assistant-1", type: "assistant_message", timestamp: 1764374401500, assistant_message: { content: "Primeira resposta." } },
      { id: "evt-user-1", type: "user_message", timestamp: 1764374401000, user_message: { content: "Solicitação enviada à Manus." } },
      { id: "evt-explanation-1", type: "explanation", timestamp: 1764374402600, explanation: { content: "Raciocínio interno não deve ser exibido." } },
    ];

    await expect(persistManusConversationMessages(task, events, 64)).resolves.toEqual({
      persisted: 5, skipped: 0, received: 6,
    });
    expect(dbMock.createManusConversationMessage).toHaveBeenNthCalledWith(1, expect.objectContaining({
      taskId: 64, senderId: 7360, typeId: 4, isAssistant: false,
      externalMessageId: "evt-user-1", content: "Solicitação enviada à Manus.",
      createdAt: new Date(1764374401000),
    }));
    expect(dbMock.createManusConversationMessage).toHaveBeenNthCalledWith(2, expect.objectContaining({
      taskId: 64, senderId: 7360, typeId: 6, isAssistant: true,
      externalMessageId: "evt-assistant-1", content: "Primeira resposta.",
      createdAt: new Date(1764374401500),
    }));
    expect(dbMock.createManusConversationMessage).toHaveBeenNthCalledWith(3, expect.objectContaining({
      taskId: 64, senderId: 7360, typeId: 6, isAssistant: true,
      externalMessageId: "evt-assistant-2", content: "Segunda resposta.",
    }));
    expect(dbMock.createManusConversationMessage).toHaveBeenNthCalledWith(4, expect.objectContaining({
      taskId: 64, senderId: 7360, typeId: 6, isAssistant: true,
      externalMessageId: "evt-status-1", content: "Estado Manus: RUNNING\nExecutando a etapa de validação.",
    }));
    expect(dbMock.createManusConversationMessage).toHaveBeenNthCalledWith(5, expect.objectContaining({
      taskId: 64, senderId: 7360, typeId: 6, isAssistant: true,
      externalMessageId: "evt-tool-1", content: "Ação Manus: browser.search — Pesquisou fontes oficiais.",
    }));
    expect(dbMock.createManusConversationMessage).not.toHaveBeenCalledWith(expect.objectContaining({
      externalMessageId: "evt-explanation-1",
    }));
  });

  it("envia texto pela API task.sendMessage e exige confirmação de entrega", async () => {
    const task = { id: 992, agentId: 26, manusTaskId: "manus-send-992" } as any;
    vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({
      ok: true,
      request_id: "request-send-992",
      status: "delivered",
    }), { status: 200 }));

    await expect(sendManusMessage(task, "Mensagem direta do SCP.")).resolves.toEqual({
      requestId: "request-send-992",
      status: "delivered",
    });

    expect(fetch).toHaveBeenCalledWith(
      "https://api.manus.ai/v2/task.sendMessage",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          task_id: "manus-send-992",
          message: {
            content: [{
              type: "text",
              text: "Mensagem direta do SCP.",
              visibility: "visible",
            }],
          },
        }),
        headers: expect.objectContaining({ "x-manus-api-key": "fixture-token" }),
      }),
    );
  });

  it("sincroniza continuamente mensagens e atividade da execução-filha na conversa da missão-raiz", async () => {
    const root = {
      id: 990, parentTaskId: null, createdBy: 7360, agentId: null, manusTaskId: null,
    };
    const child = {
      id: 991, parentTaskId: 990, createdBy: 7360, agentId: 26,
      manusTaskId: "manus-live-991", manusStatus: "running", lastSyncedAt: new Date(),
    };
    dbMock.getAllTasksGlobal.mockResolvedValue([root, child]);
    dbMock.getTaskById.mockResolvedValue(root);
    dbMock.getMissionRootTaskId.mockResolvedValue(990);
    dbMock.getTasksByParentId.mockResolvedValue([child]);
    dbMock.getManusCredentialsForAgent.mockResolvedValue({ manusToken: "fixture-live-token" });
    dbMock.getAllMessageTypes.mockResolvedValue([
      { id: 4, name: "Message" },
      { id: 6, name: "Reply" },
    ]);
    dbMock.reconcileManusOutboundMessage.mockResolvedValue(false);
    vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({
      ok: true,
      messages: [
        {
          id: "evt-live-991",
          type: "assistant_message",
          timestamp: 1764374402000,
          assistant_message: { content: "Resposta sincronizada." },
        },
      ],
    }), { status: 200 }));

    const result = await syncActiveManusConversations();

    expect(result).toEqual([{
      taskId: 990,
      persisted: 1,
      skipped: 0,
      received: 1,
    }]);
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining("/task.listMessages?task_id=manus-live-991"),
      expect.objectContaining({
        method: "GET",
        headers: expect.objectContaining({ "x-manus-api-key": "fixture-live-token" }),
      }),
    );
    expect(dbMock.createManusConversationMessage).toHaveBeenCalledWith(expect.objectContaining({
      taskId: 990,
      senderId: 7360,
      externalMessageId: "evt-live-991",
      content: "Resposta sincronizada.",
      isAssistant: true,
    }));
  });

  it("não fabrica execução quando a resposta mockada não contém task_id", async () => {
    mockCreateManusTaskResponse({ ok: true, task: {} });

    await expect(createManusTask({ id: 103, agentId: 7, title: "Sem ID", createdBy: 5 } as any))
      .rejects.toThrow("A API Manus não retornou task_id.");
    expect(dbMock.updateTaskExecution).not.toHaveBeenCalled();
  });

  it("não trata resposta assistant antiga como retorno novo sem ID", () => {
    const before = [
      { type: "assistant_message", assistant_message: { content: "resposta anterior" } },
    ];
    const after = [
      { type: "assistant_message", assistant_message: { content: "resposta nova" } },
      ...before,
    ];
    expect(findNewAssistantReply(before, after)).toBe("resposta nova");
  });
});
