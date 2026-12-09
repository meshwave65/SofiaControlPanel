import { describe, expect, it } from "vitest";
import { buildSofiaGeneralConversation, SOFIA_GENERAL_MESSAGE_TOOLS } from "./messageService";

describe("Sofia general system mission tool", () => {
  it("exposes system mission creation with a required title and strict arguments", () => {
    const tool = SOFIA_GENERAL_MESSAGE_TOOLS.find(
      (item) => item.function.name === "create_system_mission",
    );

    expect(tool).toBeDefined();
    expect(tool?.function.parameters.required).toContain("title");
    expect(tool?.function.parameters.additionalProperties).toBe(false);
  });

  it("instructs Sofia to create a mission only after an explicit operator request", () => {
    const conversation = buildSofiaGeneralConversation([]);
    const systemPrompt = conversation[0]?.content;

    expect(systemPrompt).toContain("somente quando o operador pedir explicitamente");
    expect(systemPrompt).toContain("Não use create_system_mission para brainstorming");
    expect(systemPrompt).toContain("Nunca afirme que a execução externa começou");
  });
});
