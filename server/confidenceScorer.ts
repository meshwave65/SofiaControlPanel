export type ConfidenceEvidence = {
  key: string;
  value: number;
  reliability: number;
  likelihoodRatio: number;
};

export type ConfidenceAssessment = {
  posterior: number;
  decision: string;
  mode: string;
  evidence: ConfidenceEvidence[];
};

export type ConfidenceResult = {
  score: number;
  anomalyCount: number;
  signals: ConfidenceEvidence[];
  explanation: string;
};

function clampScore(value: number) {
  return Math.max(0, Math.min(100, Math.round(value)));
}

/**
 * Converte o posterior heurístico em um ranking operacional observável.
 * O resultado não é autenticação, identidade forte ou autorização.
 */
export function scoreArcConfidence(assessment: ConfidenceAssessment): ConfidenceResult {
  const posterior = Number(assessment.posterior);
  const safePosterior = Number.isFinite(posterior) ? Math.max(0, Math.min(1, posterior)) : 0;
  const anomalies = assessment.evidence.filter((item) => item.likelihoodRatio < 1);
  const score = clampScore(safePosterior * 100);
  const positive = assessment.evidence.filter((item) => item.likelihoodRatio > 1).map((item) => item.key);
  const negative = anomalies.map((item) => item.key);
  const explanation = [
    `Confiança operacional heurística: ${score}/100 (${assessment.decision}, ${assessment.mode}).`,
    `Sinais favoráveis: ${positive.length > 0 ? positive.join(", ") : "nenhum"}.`,
    `Sinais anômalos/desfavoráveis: ${negative.length > 0 ? negative.join(", ") : "nenhum"}.`,
    "Informativo em shadow mode; não é autenticação forte, prova de presença ou autorização externa.",
  ].join(" ");
  return { score, anomalyCount: anomalies.length, signals: assessment.evidence, explanation };
}
