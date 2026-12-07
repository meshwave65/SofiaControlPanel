import { describe, expect, it } from "vitest";
import { scoreArcConfidence } from "./confidenceScorer";

describe("scoreArcConfidence", () => {
  it("converte posterior em score limitado e conta sinais desfavoráveis", () => {
    const result = scoreArcConfidence({
      posterior: 0.72,
      decision: "REVIEW",
      mode: "shadow",
      evidence: [
        { key: "heartbeat_recent", value: 1, reliability: 0.9, likelihoodRatio: 3 },
        { key: "agent_online", value: 0, reliability: 0.8, likelihoodRatio: 0.6 },
      ],
    });
    expect(result.score).toBe(72);
    expect(result.anomalyCount).toBe(1);
    expect(result.explanation).toContain("shadow mode");
  });

  it("não produz score fora de 0..100 para posterior inválido", () => {
    expect(scoreArcConfidence({ posterior: 3, decision: "ALLOW", mode: "shadow", evidence: [] }).score).toBe(100);
    expect(scoreArcConfidence({ posterior: -1, decision: "DENY", mode: "shadow", evidence: [] }).score).toBe(0);
    expect(scoreArcConfidence({ posterior: Number.NaN, decision: "DENY", mode: "shadow", evidence: [] }).score).toBe(0);
  });
});
