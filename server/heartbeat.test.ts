import { describe, expect, it } from "vitest";
import { isDispatchHeartbeatCandidate, isDispatchRetryCandidate, isProgressAgentWaitRecoveryCandidate } from "./heartbeat";

describe("dispatch retry eligibility", () => {
  it("retries a persisted dispatch_pending marker", () => {
    expect(isDispatchRetryCandidate("dispatch_pending")).toBe(true);
  });

  it("continues retrying tasks waiting for an available or pinned agent", () => {
    expect(isDispatchRetryCandidate("waiting_for_available_agent")).toBe(true);
    expect(isDispatchRetryCandidate("waiting_for_pinned_agent")).toBe(true);
  });

  it("dispatches legacy waiting_for_github_sync tasks without checking GitHub", () => {
    expect(isDispatchRetryCandidate("waiting_for_github_sync")).toBe(true);
    expect(isDispatchHeartbeatCandidate({ manusStatus: "waiting_for_github_sync" })).toBe(true);
    expect(isDispatchHeartbeatCandidate({ manusStatus: "dispatch_pending" })).toBe(true);
  });

  it("does not retry unrelated or terminal execution states", () => {
    expect(isDispatchRetryCandidate(null)).toBe(false);
    expect(isDispatchRetryCandidate(undefined)).toBe(false);
    expect(isDispatchRetryCandidate("running")).toBe(false);
    expect(isDispatchRetryCandidate("dispatch_failed")).toBe(false);
  });
});


describe("recovery of orphaned tasks waiting for an agent", () => {
  const progressStatusId = 2;

  it("recovers PROGRESS tasks waiting for an agent when no Manus ID exists", () => {
    expect(isProgressAgentWaitRecoveryCandidate({ statusId: progressStatusId, manusTaskId: null, manusStatus: "waiting_for_available_agent" }, progressStatusId)).toBe(true);
    expect(isProgressAgentWaitRecoveryCandidate({ statusId: progressStatusId, manusTaskId: null, manusStatus: "waiting_for_pinned_agent" }, progressStatusId)).toBe(true);
  });

  it("does not recover dispatch_pending because the external request outcome may be ambiguous", () => {
    expect(isProgressAgentWaitRecoveryCandidate({ statusId: progressStatusId, manusTaskId: null, manusStatus: "dispatch_pending" }, progressStatusId)).toBe(false);
  });

  it("does not recover tasks with a Manus ID or a non-PROGRESS status", () => {
    expect(isProgressAgentWaitRecoveryCandidate({ statusId: progressStatusId, manusTaskId: "existing-manus-task", manusStatus: "waiting_for_available_agent" }, progressStatusId)).toBe(false);
    expect(isProgressAgentWaitRecoveryCandidate({ statusId: 1, manusTaskId: null, manusStatus: "waiting_for_available_agent" }, progressStatusId)).toBe(false);
  });
});
