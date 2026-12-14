import { beforeEach, describe, expect, it, vi } from "vitest";

const dbMock = vi.hoisted(() => ({
  getTaskById: vi.fn(),
  getUserByOpenId: vi.fn(),
  getAllTasksGlobal: vi.fn(),
  getAllAgentsGlobal: vi.fn(),
  getAgentPoolTaskReservations: vi.fn(),
  getInterruptedTasksForRecovery: vi.fn(),
  claimInterruptedTaskForRecovery: vi.fn(),
  claimCreditBlockedTaskForRecovery: vi.fn(),
  getMessagesByTaskId: vi.fn(),
  replaceAgentEligibilityPool: vi.fn(),
  getFirstEligibleAgentFromPool: vi.fn(),
  removeAgentFromEligibilityPool: vi.fn(),
  consumeAgentFromEligibilityPool: vi.fn(),
  getAgentById: vi.fn(),
  getTaskStatusIdByName: vi.fn(),
  getTaskStatusNameById: vi.fn(),
  hasExecutionReadyMissionDocuments: vi.fn(),
  hasValidatedMissionTR: vi.fn(),
  inspectTaskDispatchAuthorization: vi.fn(),
  getTasksByParentId: vi.fn(),
  updateTaskStatus: vi.fn(),
  claimStagedTask: vi.fn(),
  claimStagedTaskWithAvailableAgent: vi.fn(),
  reserveStagedTaskForAgent: vi.fn(),
  markAgentCredentialInvalid: vi.fn(),
  requeueTaskAfterDispatchFailure: vi.fn(),
  reassignTaskAgent: vi.fn(),
  getAgentsByOwnerId: vi.fn(),
  getManusCredentialsForAgent: vi.fn(),
  recordAgentCreditSyncError: vi.fn(),
  updateTaskExecution: vi.fn(),
  createTask: vi.fn(),
  getOrCreateActivityEventType: vi.fn(),
  createActivityLog: vi.fn(),
}));

const manusMock = vi.hoisted(() => ({
  createManusTask: vi.fn(),
  prepareManusTaskPayload: vi.fn(),
  getManusCheckpoint: vi.fn(),
  sendManusMessage: vi.fn(),
  syncAgentCredits: vi.fn(),
}));

vi.mock("./db", () => dbMock);
vi.mock("./manusExecutionService", () => manusMock);

import { SofiaOrchestrator } from "./sofiaOrchestrator";

describe("SofiaOrchestrator.resumeCreditBlockedTasks", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    dbMock.getAllTasksGlobal.mockResolvedValue([
      { id: 42, manusStatus: "waiting_credit", agentId: 7, createdBy: 5 },
    ]);
    dbMock.getTaskStatusIdByName.mockResolvedValue(2);
  });

  it("claims credit exhaustion atomically and hands the checkpoint to the normal dispatcher without rechecking stale credits", async () => {
    dbMock.getAllTasksGlobal.mockResolvedValue([{
      id: 42,
      manusStatus: "waiting_credit",
      agentId: 7,
      agentPinned: false,
      manusTaskId: "old-manus-task-42",
      createdBy: 5,
    }]);
    dbMock.inspectTaskDispatchAuthorization.mockResolvedValue({
      authorized: true,
      requiresActionPlanUnit: false,
      idempotencyKey: null,
      reason: null,
    });
    dbMock.hasValidatedMissionTR.mockResolvedValue(true);
    manusMock.getManusCheckpoint.mockResolvedValue("Checkpoint confirmado da execução anterior.");
    dbMock.claimCreditBlockedTaskForRecovery.mockResolvedValue({
      previousManusTaskId: "old-manus-task-42",
    });
    dbMock.getOrCreateActivityEventType.mockResolvedValue({ id: 7 });
    dbMock.createActivityLog.mockResolvedValue(undefined);
    dbMock.getTaskById.mockResolvedValue({ id: 42, agentId: null });
    const startTask = vi.spyOn(SofiaOrchestrator, "startTask").mockResolvedValue({
      waitingForAgent: true,
    });

    const result = await SofiaOrchestrator.resumeCreditBlockedTasks();

    expect(dbMock.claimCreditBlockedTaskForRecovery).toHaveBeenCalledWith(
      42,
      7,
      2,
      "Checkpoint confirmado da execução anterior.",
    );
    expect(startTask).toHaveBeenCalledWith(42, undefined, undefined, 7);
    expect(manusMock.syncAgentCredits).not.toHaveBeenCalled();
    expect(result).toEqual([{
      taskId: 42,
      action: "waiting_for_replacement_agent",
      agentId: null,
    }]);
    startTask.mockRestore();
  });

  it("does not resume a credit-blocked ACTION_PLAN unit without current persisted authorization", async () => {
    dbMock.inspectTaskDispatchAuthorization.mockResolvedValueOnce({
      authorized: false,
      requiresActionPlanUnit: true,
      idempotencyKey: null,
      reason: "plano foi substituído",
    });

    const result = await SofiaOrchestrator.resumeCreditBlockedTasks();

    expect(result).toEqual([]);
    expect(dbMock.getAllAgentsGlobal).not.toHaveBeenCalled();
    expect(manusMock.sendManusMessage).not.toHaveBeenCalled();
    expect(manusMock.createManusTask).not.toHaveBeenCalled();
  });
});

describe("SofiaOrchestrator.processTask", () => {
  it("delegates legacy callers to the single automatic dispatch pipeline", async () => {
    const expected = { started: false, waitingForAgent: true };
    const startTaskSpy = vi.spyOn(SofiaOrchestrator, "startTask").mockResolvedValueOnce(expected);

    await expect(SofiaOrchestrator.processTask(10)).resolves.toBe(expected);
    expect(startTaskSpy).toHaveBeenCalledWith(10);

    startTaskSpy.mockRestore();
  });
});

describe("SofiaOrchestrator.startTask", () => {
  const stagedTask = {
    id: 30,
    title: "Missão de teste",
    description: "Executar uma verificação simples.",
    statusId: 1,
    priorityId: 1,
    createdBy: 5,
    agentId: null,
    agentPinned: false,
    creatorType: "user",
    ownerUserId: null,
    parentTaskId: null,
    manusTaskId: null,
  };
  const claimedTask = { ...stagedTask, agentId: 6, statusId: 6, manusStatus: "dispatching" };

  beforeEach(async () => {
    vi.resetAllMocks();
    manusMock.prepareManusTaskPayload.mockResolvedValue({ text: "prompt dentro do orçamento", attachments: [] });
    dbMock.hasExecutionReadyMissionDocuments.mockResolvedValue(true);
    dbMock.hasValidatedMissionTR.mockResolvedValue(true);
    dbMock.inspectTaskDispatchAuthorization.mockResolvedValue({ authorized: true, requiresActionPlanUnit: false, idempotencyKey: null, reason: null });
    dbMock.getTaskStatusNameById.mockImplementation(async (id: number) =>
      id === 1 ? "STAGED" : id === 2 ? "PROGRESS" : id === 6 ? "DISPATCHED" : "PAUSED"
    );
    dbMock.getTaskStatusIdByName.mockImplementation(async (name: string) => {
      if (name === "STAGED") return 1;
      if (name === "DISPATCHED") return 6;
      if (name === "PROGRESS") return 2;
      if (name === "FAIL") return 5;
      return 4;
    });
    dbMock.getTasksByParentId.mockResolvedValue([]);
    dbMock.getOrCreateActivityEventType.mockResolvedValue({ id: 7 });
    dbMock.createActivityLog.mockResolvedValue(undefined);
    dbMock.updateTaskExecution.mockResolvedValue(undefined);
    dbMock.updateTaskStatus.mockResolvedValue(undefined);
    dbMock.getAgentsByOwnerId.mockResolvedValue([{ id: 6, hasCredential: true, status: "online", creditsUpdatedAt: new Date() }]);
    dbMock.getAgentPoolTaskReservations.mockResolvedValue([]);
    dbMock.getInterruptedTasksForRecovery.mockResolvedValue([]);
    dbMock.claimInterruptedTaskForRecovery.mockResolvedValue(null);
    dbMock.getMessagesByTaskId.mockResolvedValue([]);
    dbMock.replaceAgentEligibilityPool.mockResolvedValue(1);
    dbMock.getFirstEligibleAgentFromPool.mockResolvedValue(6);
    dbMock.removeAgentFromEligibilityPool.mockResolvedValue(undefined);
    dbMock.consumeAgentFromEligibilityPool.mockResolvedValue(true);
    dbMock.getAgentById.mockResolvedValue({ id: 6, creditsRemaining: 300 });
    dbMock.getAllAgentsGlobal.mockResolvedValue([{
      id: 6, ownerId: 5, status: "online", connectionStatus: "connected",
      manusToken: "encrypted-token", dispatchBusy: false, creditsRemaining: 300,
      creditsUpdatedAt: new Date(Date.now() - 60 * 60 * 1000),
    }]);
    dbMock.getManusCredentialsForAgent.mockResolvedValue({ manusToken: "fixture-manus-token" });
    dbMock.getAllTasksGlobal.mockResolvedValue([{ ...stagedTask, agentId: null, agentPinned: false }]);
    manusMock.syncAgentCredits.mockResolvedValue(100);
    await SofiaOrchestrator.refreshAgentEligibilityPool();
  });

  it("requeues an interrupted task from an offline agent with its checkpoint and the first eligible executor", async () => {
    const interruptedTask = {
      ...stagedTask,
      id: 44,
      statusId: 4,
      agentId: 7,
      manusTaskId: "old-manus-task-44",
      manusStatus: "execution_interrupted",
    };
    const stagedRecoveryTask = {
      ...interruptedTask,
      statusId: 1,
      agentId: null,
      manusTaskId: null,
      manusStatus: "dispatch_pending",
      continuationContext: "Checkpoint confirmado da execução anterior.",
    };
    const claimedRecoveryTask = {
      ...stagedRecoveryTask,
      agentId: 6,
      statusId: 6,
      manusStatus: "dispatching",
    };
    dbMock.getInterruptedTasksForRecovery.mockResolvedValue([interruptedTask]);
    dbMock.claimInterruptedTaskForRecovery.mockResolvedValue({
      task: stagedRecoveryTask,
      previousManusTaskId: "old-manus-task-44",
    });
    dbMock.getTaskById
      .mockResolvedValueOnce(interruptedTask)
      .mockResolvedValueOnce(stagedRecoveryTask)
      .mockResolvedValueOnce(claimedRecoveryTask);
    manusMock.getManusCheckpoint.mockResolvedValue("Checkpoint confirmado da execução anterior.");
    dbMock.reserveStagedTaskForAgent.mockResolvedValue(claimedRecoveryTask);
    manusMock.createManusTask.mockResolvedValue({ manusTaskId: "new-manus-task-44" });

    const result = await SofiaOrchestrator.recoverInterruptedTasksFromUnavailableAgents();

    expect(result).toEqual([{
      taskId: 44,
      previousAgentId: 7,
      waitingForAgent: false,
      executionSubmitted: true,
    }]);
    expect(dbMock.claimInterruptedTaskForRecovery).toHaveBeenCalledWith(
      44,
      7,
      1,
      "Checkpoint confirmado da execução anterior.",
    );
    expect(dbMock.updateTaskExecution).not.toHaveBeenCalled();
    expect(dbMock.reassignTaskAgent).not.toHaveBeenCalled();
    expect(dbMock.updateTaskStatus).not.toHaveBeenCalled();
    expect(dbMock.getFirstEligibleAgentFromPool).toHaveBeenCalledWith(undefined, undefined);
    expect(dbMock.removeAgentFromEligibilityPool).toHaveBeenCalledWith(7);
    expect(dbMock.reserveStagedTaskForAgent).toHaveBeenCalledWith(44, 1, 6, 6);
    expect(manusMock.prepareManusTaskPayload).toHaveBeenCalledWith(
      stagedRecoveryTask,
      "Checkpoint confirmado da execução anterior.",
    );
    expect(manusMock.createManusTask).toHaveBeenCalledWith(
      claimedRecoveryTask,
      "Checkpoint confirmado da execução anterior.",
      { text: "prompt dentro do orçamento", attachments: [] },
    );
    expect(dbMock.createActivityLog).toHaveBeenCalledWith(expect.objectContaining({
      agentId: 7,
      taskId: 44,
      details: expect.stringContaining("old-manus-task-44"),
    }));
  });

  it("blocks an approved ACTION_PLAN task when no persisted unit authorization exists", async () => {
    dbMock.getTaskById.mockResolvedValueOnce(stagedTask);
    dbMock.inspectTaskDispatchAuthorization.mockResolvedValueOnce({
      authorized: false,
      requiresActionPlanUnit: true,
      idempotencyKey: null,
      reason: "unidade sem vínculo aprovado",
    });

    await expect(SofiaOrchestrator.startTask(30)).rejects.toThrow("unidade sem vínculo aprovado");

    expect(dbMock.reserveStagedTaskForAgent).not.toHaveBeenCalled();
    expect(dbMock.getAgentsByOwnerId).not.toHaveBeenCalled();
    expect(manusMock.createManusTask).not.toHaveBeenCalled();
  });

  it("requires the persisted idempotency key for ACTION_PLAN unit dispatch", async () => {
    dbMock.getTaskById.mockResolvedValueOnce(stagedTask);
    dbMock.inspectTaskDispatchAuthorization.mockResolvedValueOnce({
      authorized: true,
      requiresActionPlanUnit: true,
      idempotencyKey: "unit-idempotency-key-0001",
      reason: null,
    });

    await expect(SofiaOrchestrator.startTask(30)).rejects.toThrow("chave de idempotência persistida");

    expect(dbMock.reserveStagedTaskForAgent).not.toHaveBeenCalled();
    expect(manusMock.createManusTask).not.toHaveBeenCalled();
  });

  it("does not treat a PAUSED mission with an assigned agent as an in-flight claim", async () => {
    dbMock.getTaskById.mockResolvedValueOnce({ ...stagedTask, statusId: 3 });

    const result = await SofiaOrchestrator.startTask(30);

    expect(result).toMatchObject({
      started: false,
      executionStarted: false,
      externalTaskIds: [],
    });
    expect(dbMock.reserveStagedTaskForAgent).not.toHaveBeenCalled();
    expect(dbMock.getAgentsByOwnerId).not.toHaveBeenCalled();
    expect(manusMock.createManusTask).not.toHaveBeenCalled();
    expect(manusMock.syncAgentCredits).not.toHaveBeenCalled();
  });

  it("does not start a PROGRESS task again when its external task ID is still absent", async () => {
    const claimedButNotDispatched = { ...stagedTask, statusId: 2, manusTaskId: null };
    dbMock.getTaskById.mockResolvedValueOnce(claimedButNotDispatched);

    const result = await SofiaOrchestrator.startTask(30);

    expect(result).toMatchObject({ started: false, executionStarted: false });
    expect(dbMock.hasExecutionReadyMissionDocuments).not.toHaveBeenCalled();
    expect(dbMock.reserveStagedTaskForAgent).not.toHaveBeenCalled();
    expect(manusMock.createManusTask).not.toHaveBeenCalled();
  });

  it("pre-validates the prompt before reserving an agent", async () => {
    dbMock.getTaskById.mockResolvedValueOnce(stagedTask);
    manusMock.prepareManusTaskPayload.mockRejectedValueOnce(new Error("prompt exceeds safe budget"));

    await expect(SofiaOrchestrator.startTask(30)).rejects.toThrow("prompt exceeds safe budget");

    expect(manusMock.prepareManusTaskPayload).toHaveBeenCalledWith(stagedTask, undefined);
    expect(dbMock.reserveStagedTaskForAgent).not.toHaveBeenCalled();
    expect(manusMock.createManusTask).not.toHaveBeenCalled();
    expect(dbMock.updateTaskStatus).not.toHaveBeenCalled();
  });

  it("dispatches a staged mission with validated TR even when no Blueprint exists", async () => {
    dbMock.getTaskById.mockResolvedValueOnce(stagedTask);
    dbMock.reserveStagedTaskForAgent.mockResolvedValueOnce(claimedTask);
    manusMock.createManusTask.mockResolvedValueOnce({ manusTaskId: "manus-tr-only", status: "dispatched" });

    const result = await SofiaOrchestrator.startTask(30);

    expect(dbMock.hasValidatedMissionTR).toHaveBeenCalledWith(30);
    expect(dbMock.hasExecutionReadyMissionDocuments).not.toHaveBeenCalled();
    expect(manusMock.createManusTask).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({
      started: true,
      executionStarted: false,
      executionSubmitted: true,
      externalTaskIds: ["manus-tr-only"],
    });
  });

  it("keeps an agent eligible when its last successful credit snapshot is older than 60 seconds", async () => {
    dbMock.getTaskById.mockResolvedValueOnce(stagedTask);
    dbMock.reserveStagedTaskForAgent.mockResolvedValueOnce(claimedTask);
    manusMock.createManusTask.mockResolvedValueOnce({ manusTaskId: "manus-stale-credit-snapshot", status: "dispatched" });

    await SofiaOrchestrator.startTask(30);

    expect(dbMock.reserveStagedTaskForAgent).toHaveBeenCalledWith(30, 1, 6, 6);
    expect(manusMock.syncAgentCredits).not.toHaveBeenCalled();
  });

  it("atomically claims a staged task and creates one Manus execution", async () => {
    dbMock.getTaskById.mockResolvedValueOnce(stagedTask);
    dbMock.reserveStagedTaskForAgent.mockResolvedValueOnce(claimedTask);
    manusMock.createManusTask.mockResolvedValueOnce({ manusTaskId: "manus-123", status: "dispatched" });

    dbMock.getAllAgentsGlobal.mockClear();
    dbMock.getAgentPoolTaskReservations.mockClear();
    dbMock.getManusCredentialsForAgent.mockClear();
    const result = await SofiaOrchestrator.startTask(30);

    expect(dbMock.getFirstEligibleAgentFromPool).toHaveBeenCalledWith(undefined, undefined);
    expect(dbMock.getAllAgentsGlobal).toHaveBeenCalledTimes(1);
    expect(dbMock.getAgentPoolTaskReservations).toHaveBeenCalledTimes(1);
    expect(dbMock.getManusCredentialsForAgent).toHaveBeenCalledWith(6);
    expect(dbMock.reserveStagedTaskForAgent).toHaveBeenCalledWith(30, 1, 6, 6);
    expect(manusMock.createManusTask).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({
      started: true,
      executionStarted: false,
      executionSubmitted: true,
      externalTaskIds: ["manus-123"],
    });
  });

  it("does not create a second execution when another dispatcher already claimed the task", async () => {
    dbMock.getTaskById
      .mockResolvedValueOnce(stagedTask)
      .mockResolvedValueOnce(claimedTask);
    dbMock.reserveStagedTaskForAgent.mockResolvedValueOnce(null);

    const result = await SofiaOrchestrator.startTask(30);

    expect(result).toMatchObject({ started: false, executionStarted: false });
    expect(dbMock.updateTaskExecution).not.toHaveBeenCalled();
    expect(manusMock.createManusTask).not.toHaveBeenCalled();
  });

  it("keeps the mission staged and records an explicit wait when no agent is eligible", async () => {
    dbMock.getAllAgentsGlobal.mockResolvedValue([]);
    await SofiaOrchestrator.refreshAgentEligibilityPool();
    dbMock.getFirstEligibleAgentFromPool.mockResolvedValueOnce(null);
    dbMock.getTaskById
      .mockResolvedValueOnce(stagedTask)
      .mockResolvedValueOnce({ ...stagedTask, manusStatus: "waiting_for_available_agent" });

    const result = await SofiaOrchestrator.startTask(30);

    expect(result).toMatchObject({
      started: false,
      executionStarted: false,
      waitingForAgent: true,
      task: { manusStatus: "waiting_for_available_agent" },
    });
    expect(dbMock.updateTaskExecution).toHaveBeenCalledWith(30, {
      manusStatus: "waiting_for_available_agent",
    });
    expect(manusMock.createManusTask).not.toHaveBeenCalled();
  });

  it("dispatches a system-created mission through the same global agent queue", async () => {
    const systemTask = { ...stagedTask, createdBy: 9365, creatorType: "system", ownerUserId: null };
    dbMock.getTaskById.mockResolvedValueOnce(systemTask);
    dbMock.reserveStagedTaskForAgent.mockResolvedValueOnce(claimedTask);
    manusMock.createManusTask.mockResolvedValueOnce({ manusTaskId: "manus-system", status: "dispatched" });

    const result = await SofiaOrchestrator.startTask(30);

    expect(dbMock.getUserByOpenId).not.toHaveBeenCalled();
    expect(dbMock.getFirstEligibleAgentFromPool).toHaveBeenCalledWith(undefined, undefined);
    expect(dbMock.reserveStagedTaskForAgent).toHaveBeenCalledWith(30, 1, 6, 6);
    expect(result).toMatchObject({ executionSubmitted: true, executionStarted: false });
  });

  it("requeues an automatic mission when Manus explicitly rejects the selected credential", async () => {
    dbMock.getTaskById.mockResolvedValueOnce(stagedTask);
    dbMock.reserveStagedTaskForAgent.mockResolvedValueOnce(claimedTask);
    dbMock.markAgentCredentialInvalid.mockResolvedValueOnce(undefined);
    dbMock.requeueTaskAfterDispatchFailure.mockResolvedValueOnce(true);
    dbMock.getTaskById.mockResolvedValueOnce({ ...stagedTask, manusStatus: "dispatch_pending" });
    manusMock.createManusTask.mockRejectedValueOnce(new Error("Manus API returned HTTP 401: invalid API key"));

    const result = await SofiaOrchestrator.startTask(30);

    expect(dbMock.markAgentCredentialInvalid).toHaveBeenCalledWith(6, expect.stringContaining("401"));
    expect(dbMock.requeueTaskAfterDispatchFailure).toHaveBeenCalledWith(30, 6, 6, 1);
    expect(result).toMatchObject({ retryScheduled: true, executionSubmitted: false });
  });

  it("persists dispatch_failed/FAIL and an activity event when the external adapter errors", async () => {
    dbMock.getTaskById.mockResolvedValueOnce(stagedTask);
    dbMock.reserveStagedTaskForAgent.mockResolvedValueOnce(claimedTask);
    manusMock.createManusTask.mockRejectedValueOnce(new Error("fixture Manus timeout"));

    await expect(SofiaOrchestrator.startTask(30)).rejects.toThrow("fixture Manus timeout");

    expect(dbMock.updateTaskExecution).toHaveBeenCalledWith(30, expect.objectContaining({
      manusStatus: "dispatch_failed",
      completedAt: null,
    }));
    expect(dbMock.updateTaskStatus).toHaveBeenCalledWith(30, 5);
    expect(dbMock.createActivityLog).toHaveBeenCalledWith(expect.objectContaining({
      taskId: 30,
      details: "fixture Manus timeout",
    }));
  });
});

describe("SofiaOrchestrator.factorizeTask", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    dbMock.hasExecutionReadyMissionDocuments.mockResolvedValue(true);
    dbMock.inspectTaskDispatchAuthorization.mockResolvedValue({ authorized: true, requiresActionPlanUnit: false, idempotencyKey: null, reason: null });
    dbMock.getTaskStatusNameById.mockImplementation(async (id: number) => id === 1 ? "STAGED" : id === 2 ? "PROGRESS" : "PAUSED");
    dbMock.getTasksByParentId.mockResolvedValue([]);
    dbMock.getTaskStatusIdByName.mockResolvedValue(1);
    dbMock.getOrCreateActivityEventType.mockResolvedValue({ id: 5 });
    dbMock.createActivityLog.mockResolvedValue(undefined);
  });

  it("does not factorize or dispatch child tasks while the parent mission is PAUSED", async () => {
    dbMock.getTaskStatusNameById.mockResolvedValueOnce("PAUSED");

    await expect(SofiaOrchestrator.factorizeTask({
      id: 7,
      statusId: 3,
      title: "Missão pausada",
      description: "Análise detalhada em múltiplas etapas.",
      createdBy: 152,
      agentId: null,
      agentPinned: false,
      priorityId: 1,
      parentTaskId: null,
    })).rejects.toThrow("PAUSED não libera unidades de execução");

    expect(dbMock.createTask).not.toHaveBeenCalled();
  });

  it("factorizes an unassigned task and records activity with a null agent", async () => {
    dbMock.createTask
      .mockResolvedValueOnce([{ id: 81 }])
      .mockResolvedValueOnce([{ id: 82 }])
      .mockResolvedValueOnce([{ id: 83 }]);

    const ids = await SofiaOrchestrator.factorizeTask({
      id: 7,
      statusId: 1,
      title: "PoUW-01",
      description: "Análise detalhada em múltiplas etapas.",
      createdBy: 152,
      agentId: null,
      agentPinned: false,
      priorityId: 1,
    });

    expect(ids).toEqual([81, 82, 83]);
    expect(dbMock.createActivityLog).toHaveBeenCalledTimes(3);
    expect(dbMock.createActivityLog).toHaveBeenCalledWith(expect.objectContaining({
      agentId: null,
      taskId: 7,
    }));
  });

  it("resumes a partial factorization without duplicating existing subtasks", async () => {
    dbMock.getTasksByParentId.mockResolvedValueOnce([
      { id: 8, title: "Análise Estrutural: PoUW-01" },
    ]);
    dbMock.createTask
      .mockResolvedValueOnce([{ id: 82 }])
      .mockResolvedValueOnce([{ id: 83 }]);

    const ids = await SofiaOrchestrator.factorizeTask({
      id: 7,
      statusId: 1,
      title: "PoUW-01",
      description: "Análise detalhada em múltiplas etapas.",
      createdBy: 152,
      agentId: null,
      agentPinned: false,
      priorityId: 1,
    });

    expect(ids).toEqual([8, 82, 83]);
    expect(dbMock.createTask).toHaveBeenCalledTimes(2);
    expect(dbMock.createActivityLog).toHaveBeenCalledTimes(2);
  });
});


describe("SofiaOrchestrator factorization depth", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    dbMock.hasExecutionReadyMissionDocuments.mockResolvedValue(true);
    dbMock.inspectTaskDispatchAuthorization.mockResolvedValue({ authorized: true, requiresActionPlanUnit: false, idempotencyKey: null, reason: null });
    dbMock.getTaskStatusNameById.mockImplementation(async (id: number) => id === 1 ? "STAGED" : id === 2 ? "PROGRESS" : "PAUSED");
  });

  it("does not recursively factorize a task that already has a parent", async () => {
    const subtask = {
      id: 6,
      title: "Análise Estratégica: ASSUMIR MISSIONS MATEUS",
      description: "[ESTRATÉGICA] Análise detalhada em múltiplas etapas.",
      parentTaskId: 3,
    };

    expect(SofiaOrchestrator.shouldFactorize(subtask)).toBe(false);
    await expect(SofiaOrchestrator.factorizeTask(subtask)).rejects.toThrow(
      "Esta tarefa já é uma subtarefa. A fatoração deve ser feita na missão principal.",
    );
    expect(dbMock.createTask).not.toHaveBeenCalled();
  });
});
