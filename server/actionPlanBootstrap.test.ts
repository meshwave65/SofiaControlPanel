import { beforeEach, describe, expect, it, vi } from "vitest";

const dbMock = vi.hoisted(() => ({
  getAllTasksGlobal: vi.fn(),
  getTaskStatusIdByName: vi.fn(),
  hasValidatedMissionTR: vi.fn(),
}));
vi.mock("./db", () => dbMock);

const actionPlanServiceMock = vi.hoisted(() => ({
  generateAndPersistMissionActionPlan: vi.fn(),
}));
vi.mock("./actionPlanService", () => actionPlanServiceMock);

import { reconcilePausedMissionActionPlans } from "./actionPlanBootstrap";

describe("reconcilePausedMissionActionPlans", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dbMock.getTaskStatusIdByName.mockResolvedValue(3);
    dbMock.getAllTasksGlobal.mockResolvedValue([]);
    dbMock.hasValidatedMissionTR.mockResolvedValue(true);
    actionPlanServiceMock.generateAndPersistMissionActionPlan.mockResolvedValue({
      generated: true,
      version: 2,
    });
  });

  it("processes only paused root missions without an assigned or active Manus executor", async () => {
    dbMock.getAllTasksGlobal.mockResolvedValue([
      { id: 51, missionKey: "SCP-TASK-000051", createdBy: 7, parentTaskId: null, statusId: 3, agentId: null, manusTaskId: null, manusStatus: null },
      { id: 52, createdBy: 7, parentTaskId: null, statusId: 3, agentId: 9, manusTaskId: null, manusStatus: null },
      { id: 53, createdBy: 7, parentTaskId: null, statusId: 3, agentId: null, manusTaskId: "manus-1", manusStatus: "paused" },
      { id: 54, createdBy: 7, parentTaskId: null, statusId: 2, agentId: null, manusTaskId: null, manusStatus: null },
      { id: 55, createdBy: 7, parentTaskId: 51, statusId: 3, agentId: null, manusTaskId: null, manusStatus: null },
      { id: 56, createdBy: 7, parentTaskId: null, statusId: 3, agentId: null, manusTaskId: null, manusStatus: "paused" },
    ]);

    await expect(reconcilePausedMissionActionPlans()).resolves.toMatchObject({
      scanned: 1,
      eligible: 1,
      generated: 1,
      skipped: 0,
      failed: 0,
    });
    expect(actionPlanServiceMock.generateAndPersistMissionActionPlan).toHaveBeenCalledTimes(1);
    expect(actionPlanServiceMock.generateAndPersistMissionActionPlan).toHaveBeenCalledWith({
      missionTaskId: 51,
      ownerId: 7,
    });
  });

  it("does not call the generator when the root mission has no validated TR", async () => {
    dbMock.getAllTasksGlobal.mockResolvedValue([
      { id: 51, createdBy: 7, parentTaskId: null, statusId: 3, agentId: null, manusTaskId: null, manusStatus: null },
    ]);
    dbMock.hasValidatedMissionTR.mockResolvedValue(false);

    await expect(reconcilePausedMissionActionPlans()).resolves.toMatchObject({
      scanned: 1,
      eligible: 0,
      generated: 0,
      skipped: 1,
      failed: 0,
    });
    expect(actionPlanServiceMock.generateAndPersistMissionActionPlan).not.toHaveBeenCalled();
  });

  it("continues with the next mission after one generation failure", async () => {
    dbMock.getAllTasksGlobal.mockResolvedValue([
      { id: 51, createdBy: 7, parentTaskId: null, statusId: 3, agentId: null, manusTaskId: null, manusStatus: null },
      { id: 52, createdBy: 8, parentTaskId: null, statusId: 3, agentId: null, manusTaskId: null, manusStatus: null },
    ]);
    actionPlanServiceMock.generateAndPersistMissionActionPlan
      .mockRejectedValueOnce(new Error("fixture failure"))
      .mockResolvedValueOnce({ generated: true, version: 1 });

    await expect(reconcilePausedMissionActionPlans()).resolves.toMatchObject({
      scanned: 2,
      eligible: 2,
      generated: 1,
      failed: 1,
    });
    expect(actionPlanServiceMock.generateAndPersistMissionActionPlan).toHaveBeenCalledTimes(2);
  });
});
