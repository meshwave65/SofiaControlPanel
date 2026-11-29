import { beforeEach, describe, expect, it, vi } from "vitest";

const dbMock = vi.hoisted(() => ({
  getManusCredentialsForAgent: vi.fn(),
  getAgentById: vi.fn(),
  updateTaskExecution: vi.fn(),
  getAllTasksGlobal: vi.fn(),
  updateAgentCredits: vi.fn(),
  getTaskStatusIdByName: vi.fn(),
  updateTaskStatus: vi.fn(),
  getMissionRootTaskId: vi.fn(),
  getMissionDocumentsForTask: vi.fn(),
  getMissionDocumentVersionForTask: vi.fn(),
}));

vi.mock("./db", () => dbMock);
const githubMirrorMock = vi.hoisted(() => ({ mirrorTaskArtifactToGitHub: vi.fn() }));
vi.mock("./githubMissionMirror", () => ({
  mirrorMissionToGitHub: vi.fn().mockResolvedValue({ status: "synced", missionKey: "fixture", path: "missions/fixture.md" }),
  mirrorTaskArtifactToGitHub: githubMirrorMock.mirrorTaskArtifactToGitHub,
}));
const storageMock = vi.hoisted(() => ({ uploadTaskArtifact: vi.fn() }));
vi.mock("./controlPanelStorage", () => storageMock);

import {
  createManusTask,
  findNewAssistantReply,
  persistManusTaskAttachments,
  resumeManusTask,
  stopManusTask,
  syncAgentCredits,
  syncRunningManusTasks,
} from "./manusExecutionService";

describe("manusExecutionService — fluxo controlado de execução", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dbMock.getManusCredentialsForAgent.mockResolvedValue({ manusToken: "fixture-token" });
    dbMock.getAgentById.mockResolvedValue({ id: 26, ownerId: 7360 });
    storageMock.uploadTaskArtifact.mockResolvedValue({
      path: "users/7360/tasks/63/artifacts/fixture__infografico.png",
      filename: "infografico.png",
      sizeBytes: 8,
      contentHash: "fixture-hash",
      alreadyExists: false,
    });
    githubMirrorMock.mirrorTaskArtifactToGitHub.mockResolvedValue({ status: "synced", path: "missions/fixture/artifacts/fixture__infografico.png" });
    dbMock.updateTaskExecution.mockResolvedValue(undefined);
    dbMock.updateAgentCredits.mockResolvedValue(undefined);
    dbMock.updateTaskStatus.mockResolvedValue(undefined);
    dbMock.getMissionRootTaskId.mockResolvedValue(101);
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
    expect(githubMirrorMock.mirrorTaskArtifactToGitHub).toHaveBeenCalledWith(
      63,
      "users/7360/tasks/63/artifacts/fixture__infografico.png",
      expect.any(Buffer),
      "fixture-hash",
    );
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

  it("cria execução Manus mockada e persiste o ID/status local", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, task_id: "fixture-manus-1" }), { status: 200 }));

    const result = await createManusTask({
      id: 101,
      agentId: 7,
      title: "Missão fixture",
      description: "Executar somente em ambiente controlado.",
      createdBy: 5,
    } as any);

    expect(result).toEqual({ manusTaskId: "fixture-manus-1", status: "running" });
    const requestBody = JSON.parse(String(vi.mocked(fetch).mock.calls[0][1]?.body));
    const missionPrompt = requestBody.message.content[0].text as string;
    expect(missionPrompt).toContain('"missionKind":"NOVA MISSÃO"');
    expect(missionPrompt).toContain('"initialProtocolMissing":["CHECKPOINT","HANDOFF","BLUEPRINT","FR","FOR"]');
    const initialOrder = ["(1) CHECKPOINT inicial", "(2) HANDOFF inicial", "(3) BP/BLUEPRINT", "(4) FR,", "(5) FOR,"];
    const positions = initialOrder.map((marker) => missionPrompt.indexOf(marker));
    expect(positions.every((position) => position >= 0)).toBe(true);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    expect(fetch).toHaveBeenCalledWith(
      "https://api.manus.ai/v2/task.create",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({ "x-manus-api-key": "fixture-token" }),
      }),
    );
    expect(dbMock.updateTaskExecution).toHaveBeenCalledWith(101, {
      manusTaskId: "fixture-manus-1",
      manusStatus: "running",
    });
  });

  it("classifica como continuidade quando já existe checkpoint, mesmo sem Blueprint", async () => {
    dbMock.getMissionDocumentsForTask.mockResolvedValueOnce([
      { id: 1, taskId: 101, documentKey: "TR", typeKey: "TR", latestVersion: { id: 11, version: 1, state: "VALIDATED", sourceDocumentVersionId: null } },
      { id: 2, taskId: 101, documentKey: "CHECKPOINT", typeKey: "CHECKPOINT", latestVersion: { id: 12, version: 1, state: "PUBLISHED", sourceDocumentVersionId: null } },
    ]);
    vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, task_id: "fixture-manus-continuation" }), { status: 200 }));

    await createManusTask({
      id: 101, agentId: 7, title: "Missão em continuidade", description: "Retomar do checkpoint.", createdBy: 5,
    } as any);

    const requestBody = JSON.parse(String(vi.mocked(fetch).mock.calls[0][1]?.body));
    const missionPrompt = requestBody.message.content[0].text as string;
    expect(missionPrompt).toContain('"missionKind":"CONTINUIDADE"');
    expect(missionPrompt).toContain('"checkpointPresent":true');
    expect(missionPrompt).toContain('"bpPresent":false');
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
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, messages: [] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, data: { total_credits: 88 } }), { status: 200 }));

    const result = await syncRunningManusTasks();

    expect(result).toEqual([{ taskId: 101, manusStatus: "execution_interrupted", creditsUsed: 12 }]);
    expect(dbMock.updateAgentCredits).toHaveBeenCalledWith(7, 88);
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

  it("não fabrica execução quando a resposta mockada não contém task_id", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, task: {} }), { status: 200 }));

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
