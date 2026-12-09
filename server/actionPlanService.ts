import { createHash } from "node:crypto";
import * as db from "./db";
import { invokeLLM } from "./_core/llm";
import { extractTextContent } from "./messageService";
import { validateActionPlan } from "./actionPlan";

export async function generateAndPersistMissionActionPlan(input: {
  missionTaskId: number;
  ownerId: number;
}) {
  const mission = await db.getTaskById(input.missionTaskId);
  if (!mission || mission.createdBy !== input.ownerId || mission.parentTaskId !== null) {
    throw new Error("A geração automática do ACTION_PLAN exige o proprietário da missão raiz.");
  }

  const documents = await db.getMissionDocumentsForTask(input.missionTaskId, input.ownerId, false);
  const tr = documents.find((item) => item.typeKey === "TR" && item.documentKey === "TR");
  const blueprint = documents.find((item) => item.typeKey === "BLUEPRINT" && item.documentKey === "BLUEPRINT");
  if (!tr?.latestVersion || !["VALIDATED", "ACTIVE", "REORIENTED"].includes(tr.latestVersion.state)
    || !blueprint?.latestVersion || !["READY", "ACTIVE"].includes(blueprint.latestVersion.state)
    || blueprint.latestVersion.sourceDocumentVersionId !== tr.latestVersion.id) {
    return { generated: false, reason: "TR_OR_BLUEPRINT_NOT_READY" as const };
  }

  const existing = documents.find((item) => item.typeKey === "ACTION_PLAN" && item.documentKey === "ACTION_PLAN");
  if (existing?.latestVersion?.state === "APPROVED"
    && existing.latestVersion.sourceDocumentVersionId === blueprint.latestVersion.id) {
    const registered = await db.registerMissionActionPlanUnits({
      missionTaskId: input.missionTaskId,
      ownerId: input.ownerId,
      documentId: existing.id,
      expectedVersion: existing.latestVersion.version,
      expectedContentHash: (await db.getMissionDocumentVersionForTask(
        input.missionTaskId, existing.id, existing.latestVersion.version, input.ownerId, false,
      ))?.version.contentHash ?? "",
    });
    const units = await db.listMissionActionPlanUnits(input.missionTaskId, input.ownerId);
    if (units.some((unit) => unit.operationalTaskId === null)) {
      await db.materializeApprovedMissionActionPlanUnits({
        missionTaskId: input.missionTaskId,
        ownerId: input.ownerId,
      });
    }
    return { generated: false, reused: true, registeredUnits: registered.length };
  }

  const trRecord = await db.getMissionDocumentVersionForTask(
    input.missionTaskId, tr.id, tr.latestVersion.version, input.ownerId, false,
  );
  const blueprintRecord = await db.getMissionDocumentVersionForTask(
    input.missionTaskId, blueprint.id, blueprint.latestVersion.version, input.ownerId, false,
  );
  if (!trRecord || !blueprintRecord) {
    throw new Error("Versão-fonte do TR ou Blueprint não encontrada para gerar o ACTION_PLAN.");
  }

  const eligibility = await db.inspectTaskAgentEligibility(input.missionTaskId, mission.createdBy);
  const eligibleAgents = (eligibility?.candidates ?? [])
    .filter((candidate: any) => candidate.eligible)
    .map((candidate: any) => ({
      agentId: candidate.agentId,
      name: candidate.name,
      creditsSnapshot: candidate.creditsRemaining,
      creditsUpdatedAt: candidate.creditsUpdatedAt,
    }));

  const response = await invokeLLM({
    messages: [
      {
        role: "system",
        content: [
          "Você é SOFIA e deve propor um plano de ação estruturado, em JSON puro, sem Markdown ou cercas de código.",
          "O plano deve respeitar estritamente o TR validado e o Blueprint fornecidos. Não amplie escopo nem invente fatos, dependências, prazos, ferramentas, permissões ou recursos.",
          "Divida o trabalho em unidades pequenas, com IDs T01, T02 etc., dependências explícitas e critérios objetivos de aceite.",
          "Só proponha proposedAgentId dentre os agentes elegíveis fornecidos; se nenhum for adequado, use null e explique em agentRationale.",
          "Não existe neste sistema um modelo de preço/crédito verificado por tarefa: estimatedCredits deve ser null em todas as tarefas e creditEstimateBasis deve declarar essa limitação. Não confunda saldo disponível do agente com custo estimado.",
          "approvalRequired deve ser false, pois o operador já autorizou o escopo ao validar o TR. Não amplie o TR, não invente orçamento e não execute ações fora do escopo validado.",
          "Retorne exatamente as propriedades do schema: schemaVersion, objective, expectedOutcome, tasks, globalRisks, reversibility, approvalRequired, approvalReason. Cada tarefa: id, title, description, dependsOn, proposedAgentId, agentRationale, estimatedCredits, creditEstimateBasis, acceptanceCriteria, risks, reversibility.",
        ].join("\n"),
      },
      {
        role: "user",
        content: "Missão: " + mission.title
          + "\n\nTR validado (versão " + tr.latestVersion.version + "):\n" + trRecord.version.content
          + "\n\nBlueprint vigente (versão " + blueprint.latestVersion.version + "):\n" + blueprintRecord.version.content
          + "\n\nAgentes elegíveis no snapshot (não reservados):\n" + JSON.stringify(eligibleAgents),
      },
    ],
    toolChoice: "none",
    maxTokens: 6000,
  });

  let parsed: unknown;
  try {
    parsed = JSON.parse(extractTextContent(response.choices?.[0]?.message?.content));
  } catch {
    throw new Error("A SOFIA não retornou um ACTION_PLAN JSON válido; nenhuma proposta foi persistida.");
  }
  const plan = validateActionPlan(parsed, eligibleAgents.map((agent: any) => agent.agentId));
  const content = JSON.stringify(plan, null, 2);
  const contentHash = createHash("sha256").update(content, "utf8").digest("hex");
  const version = {
    content,
    state: "APPROVED",
    authorType: "SOFIA" as const,
    sourceDocumentVersionId: blueprintRecord.version.id,
    provenance: {
      source: "validated_TR_and_READY_BLUEPRINT",
      authorizationMode: "VALIDATED_TR_SCOPE",
      authorizationBasis: "operator_approved_TR",
      sourceTRVersionId: trRecord.version.id,
      sourceTRVersionNumber: trRecord.version.version,
      sourceBlueprintVersionId: blueprintRecord.version.id,
      sourceBlueprintVersionNumber: blueprintRecord.version.version,
      eligibilityObservedAt: eligibility?.observedAt ?? null,
      eligibleAgentIds: eligibleAgents.map((agent: any) => agent.agentId),
    },
    changeSummary: "Plano estruturado e autorizado automaticamente pela SOFIA a partir do TR validado e Blueprint vigente",
    contentHash,
    publishedAt: new Date(),
  };

  let documentId: number;
  let versionNumber: number;
  if (existing) {
    const created = await db.createMissionDocumentRevision({
      taskId: input.missionTaskId,
      documentId: existing.id,
      ownerId: input.ownerId,
      canViewAll: false,
      version,
    });
    documentId = existing.id;
    versionNumber = created.version;
  } else {
    const created = await db.createMissionDocumentWithVersion({
      taskId: input.missionTaskId,
      ownerId: input.ownerId,
      canViewAll: false,
      typeKey: "ACTION_PLAN",
      documentKey: "ACTION_PLAN",
      title: "Plano de ação — " + mission.title,
      version,
    });
    documentId = created.document.id;
    versionNumber = created.version.version;
  }

  const registeredUnits = await db.registerMissionActionPlanUnits({
    missionTaskId: input.missionTaskId,
    ownerId: input.ownerId,
    documentId,
    expectedVersion: versionNumber,
    expectedContentHash: contentHash,
  });
  const materialized = await db.materializeApprovedMissionActionPlanUnits({
    missionTaskId: input.missionTaskId,
    ownerId: input.ownerId,
  });
  return { generated: true, documentId, version: versionNumber, registeredUnits, materialized };
}
