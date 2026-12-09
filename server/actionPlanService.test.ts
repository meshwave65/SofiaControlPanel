import { beforeEach, describe, expect, it, vi } from "vitest";

const dbMock = vi.hoisted(() => ({}));
vi.mock("./db", () => dbMock);

const llmMock = vi.hoisted(() => ({
  invokeLLM: vi.fn(),
}));
vi.mock("./_core/llm", () => llmMock);

vi.mock("./messageService", () => ({
  extractTextContent: (content: unknown) => typeof content === "string" ? content : "",
}));

import { validateOrRepairActionPlan } from "./actionPlanService";

const validPlan = () => ({
  schemaVersion: 1,
  objective: "Executar o escopo validado.",
  expectedOutcome: "Entregável verificado.",
  tasks: [{
    id: "T01",
    title: "Executar unidade",
    description: "Executar a unidade descrita no plano.",
    dependsOn: [],
    proposedAgentId: null,
    agentRationale: "O despachante selecionará um agente elegível.",
    estimatedCredits: null,
    creditEstimateBasis: "Não existe modelo verificado de custo por tarefa.",
    acceptanceCriteria: "Entregar o resultado descrito e verificar aderência ao TR e Blueprint.",
    risks: [],
    reversibility: "A alteração deve ser documentada e permitir restauração do estado anterior.",
  }],
  globalRisks: [],
  reversibility: "As alterações devem ser documentadas e reversíveis quando tecnicamente possível.",
  approvalRequired: false,
  approvalReason: "A autorização de escopo foi herdada do TR validado.",
});

describe("validateOrRepairActionPlan", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns a valid plan without invoking a repair", async () => {
    const plan = validPlan();

    await expect(validateOrRepairActionPlan(JSON.stringify(plan), []))
      .resolves.toEqual(plan);
    expect(llmMock.invokeLLM).not.toHaveBeenCalled();
  });

  it("requests one schema repair when the model returns incorrect field types", async () => {
    const invalid = validPlan() as any;
    invalid.tasks[0].acceptanceCriteria = true;
    invalid.tasks[0].reversibility = ["documentar", "restaurar"];
    invalid.approvalReason = null;

    const repaired = validPlan();
    llmMock.invokeLLM.mockResolvedValue({
      choices: [{ message: { content: JSON.stringify(repaired) } }],
    });

    await expect(validateOrRepairActionPlan(JSON.stringify(invalid), []))
      .resolves.toEqual(repaired);
    expect(llmMock.invokeLLM).toHaveBeenCalledTimes(1);
    expect(llmMock.invokeLLM.mock.calls[0][0].messages[1].content)
      .toContain("Erros de validação da resposta anterior");
  });

  it("fills only the dispatcher rationale when the repair still omits it", async () => {
    const incomplete = validPlan() as any;
    delete incomplete.tasks[0].agentRationale;
    llmMock.invokeLLM.mockResolvedValue({
      choices: [{ message: { content: JSON.stringify(incomplete) } }],
    });

    const repaired = await validateOrRepairActionPlan(JSON.stringify(incomplete), []);
    expect(repaired.tasks[0].agentRationale).toContain("despachante");
    expect(repaired.tasks[0].proposedAgentId).toBeNull();
  });

  it("rejects the plan if the repaired response still violates the contract", async () => {
    const invalid = validPlan() as any;
    invalid.tasks[0].acceptanceCriteria = false;
    llmMock.invokeLLM.mockResolvedValue({
      choices: [{ message: { content: JSON.stringify(invalid) } }],
    });

    await expect(validateOrRepairActionPlan(JSON.stringify(invalid), []))
      .rejects.toThrow("ACTION_PLAN continuou inválido após uma tentativa de reparo");
    expect(llmMock.invokeLLM).toHaveBeenCalledTimes(1);
  });
});
