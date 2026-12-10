import { createHash } from "node:crypto";
import * as db from "./db";
import { invokeLLM } from "./_core/llm";
import { extractTextContent } from "./messageService";
import { validateActionPlan } from "./actionPlan";

/**
 * Validates the model's JSON response and, on schema/semantic failure, asks
 * the model for one constrained repair before anything is persisted.
 */
export async function validateOrRepairActionPlan(
  rawContent: string,
  eligibleAgentIds: number[],
) {
  let validationError = "A resposta inicial não pôde ser validada.";
  try {
    const parsed = JSON.parse(rawContent);
    try {
      return validateActionPlan(parsed, eligibleAgentIds);
    } catch (error) {
      validationError = error instanceof Error ? error.message : String(error);
    }
  } catch (error) {
    validationError = error instanceof Error ? error.message : String(error);
  }

  const repairResponse = await invokeLLM({
    messages: [
      {
        role: "system",
        content: [
          "Você é um reparador estrito de ACTION_PLAN JSON.",
          "Retorne somente JSON válido, sem Markdown, comentários ou cercas de código.",
          "Preserve o objetivo, as tarefas, os IDs, os títulos, as descrições e as dependências do plano original. Não amplie escopo nem invente recursos.",
          "Corrija os tipos conforme o contrato: acceptanceCriteria é string não vazia; reversibility é string não vazia; agentRationale é string não vazia; approvalReason é string não vazia; creditEstimateBasis é string não vazia; risks e dependsOn são arrays de strings; proposedAgentId é número inteiro elegível ou null; estimatedCredits é sempre null.",
          "Se agentRationale estiver ausente, explique apenas a regra real de despacho: se proposedAgentId for null, nenhum agente está fixado e o despachante escolherá um elegível; se houver ID, ele é apenas uma sugestão e a elegibilidade será revalidada antes do despacho.",
          "Se acceptanceCriteria veio como booleano ou array, transforme o conteúdo em um critério textual verificável baseado apenas na descrição da tarefa, no TR e no Blueprint.",
          "Se reversibility veio como booleano ou array, transforme o conteúdo em uma explicação textual fiel, sem afirmar reversibilidade que não esteja sustentada.",
          "approvalRequired deve ser false e approvalReason deve declarar que a autorização de escopo foi herdada do TR validado.",
          "Remova propriedades que não pertençam ao schema. Não altere IDs ou dependências para contornar validação.",
        ].join("\n"),
      },
      {
        role: "user",
        content: [
          "Erros de validação da resposta anterior:",
          validationError,
          "",
          "Resposta JSON original:",
          rawContent,
        ].join("\n"),
      },
    ],
    toolChoice: "none",
    maxTokens: 6000,
  });

  const repairedContent = extractTextContent(repairResponse.choices?.[0]?.message?.content);
  let repaired: unknown;
  try {
    repaired = JSON.parse(repairedContent);
  } catch {
    throw new Error("A tentativa de reparo do ACTION_PLAN não retornou JSON válido.");
  }

  if (repaired && typeof repaired === "object" && !Array.isArray(repaired)) {
    const candidate = repaired as Record<string, any>;
    candidate.approvalRequired = false;
    candidate.approvalReason = typeof candidate.approvalReason === "string" && candidate.approvalReason.trim()
      ? candidate.approvalReason
      : "A autorização de escopo foi herdada do TR validado; a execução continua condicionada aos gates operacionais.";
    if (Array.isArray(candidate.tasks)) {
      for (const task of candidate.tasks) {
        if (!task || typeof task !== "object") continue;
        task.estimatedCredits = null;
        if (typeof task.agentRationale !== "string" || !task.agentRationale.trim()) {
          task.agentRationale = task.proposedAgentId == null
            ? "Nenhum agente foi fixado; o despachante selecionará um agente elegível e revalidará sua disponibilidade no momento do despacho."
            : "Agente sugerido pelo plano; o despachante revalidará elegibilidade e disponibilidade antes de atribuir a execução.";
        }
        if (typeof task.creditEstimateBasis !== "string" || !task.creditEstimateBasis.trim()) {
          task.creditEstimateBasis = "Não há modelo verificado de custo por tarefa; o saldo do agente não representa custo estimado.";
        }
      }
    }
  }

  try {
    return validateActionPlan(repaired, eligibleAgentIds);
  } catch (error) {
    throw new Error(
      "ACTION_PLAN continuou inválido após uma tentativa de reparo: "
      + (error instanceof Error ? error.message : String(error)),
    );
  }
}

export async function validateAndPersistMissionActionPlan(input: {
  missionTaskId: number;
  ownerId: number;
  authorAgentId: number;
  sourceTaskId: number;
  manusTaskId: string | null;
  messageId: string | null;
  rawContent: string;
}) {
  const mission = await db.getTaskById(input.missionTaskId);
  if (!mission || mission.createdBy !== input.ownerId || mission.parentTaskId !== null) {
    throw new Error("O ACTION_PLAN do agente exige uma missão raiz válida.");
  }

  const documents = await db.getMissionDocumentsForTask(input.missionTaskId, input.ownerId, false);
  const tr = documents.find((item) => item.typeKey === "TR" && item.documentKey === "TR");
  const blueprint = documents.find((item) => item.typeKey === "BLUEPRINT" && item.documentKey === "BLUEPRINT");
  if (!tr?.latestVersion || !["VALIDATED", "ACTIVE", "REORIENTED"].includes(tr.latestVersion.state)
    || !blueprint?.latestVersion || !["READY", "ACTIVE"].includes(blueprint.latestVersion.state)
    || blueprint.latestVersion.sourceDocumentVersionId !== tr.latestVersion.id) {
    throw new Error("ACTION_PLAN recebido antes de existir Blueprint READY vinculado ao TR validado.");
  }

  const [trRecord, blueprintRecord, eligibility] = await Promise.all([
    db.getMissionDocumentVersionForTask(input.missionTaskId, tr.id, tr.latestVersion.version, input.ownerId, false),
    db.getMissionDocumentVersionForTask(input.missionTaskId, blueprint.id, blueprint.latestVersion.version, input.ownerId, false),
    db.inspectTaskAgentEligibility(input.missionTaskId, input.ownerId),
  ]);
  if (!trRecord || !blueprintRecord) {
    throw new Error("Não foi possível recuperar as versões-fonte do TR e Blueprint.");
  }

  const eligibleAgentIds = (eligibility?.candidates ?? [])
    .filter((candidate: any) => candidate.eligible)
    .map((candidate: any) => candidate.agentId);
  const plan = await validateOrRepairActionPlan(input.rawContent, eligibleAgentIds);
  const content = JSON.stringify(plan, null, 2);
  const contentHash = createHash("sha256").update(content, "utf8").digest("hex");
  const existing = documents.find((item) => item.typeKey === "ACTION_PLAN" && item.documentKey === "ACTION_PLAN");

  let documentId: number;
  let versionNumber: number;
  if (existing?.latestVersion) {
    const latest = await db.getMissionDocumentVersionForTask(
      input.missionTaskId, existing.id, existing.latestVersion.version, input.ownerId, false,
    );
    const previousHash = latest?.version?.contentHash
      || (latest?.version?.content
        ? createHash("sha256").update(latest.version.content, "utf8").digest("hex")
        : null);
    if (previousHash === contentHash
      && existing.latestVersion.state === "APPROVED"
      && existing.latestVersion.authorType === "AGENT"
      && existing.latestVersion.sourceDocumentVersionId === blueprintRecord.version.id) {
      documentId = existing.id;
      versionNumber = existing.latestVersion.version;
    } else {
      const created = await db.createMissionDocumentRevision({
        taskId: input.missionTaskId,
        documentId: existing.id,
        ownerId: input.ownerId,
        canViewAll: false,
        version: {
          content,
          state: "APPROVED",
          authorType: "AGENT",
          authorAgentId: input.authorAgentId,
          sourceDocumentVersionId: blueprintRecord.version.id,
          provenance: {
            origin: "MANUS_AGENT_ACTION_PLAN",
            authorizationMode: "VALIDATED_TR_SCOPE",
            authorizationBasis: "operator_approved_TR",
            sourceTRVersionId: trRecord.version.id,
            sourceTRVersionNumber: trRecord.version.version,
            sourceBlueprintVersionId: blueprintRecord.version.id,
            sourceBlueprintVersionNumber: blueprintRecord.version.version,
            taskId: input.sourceTaskId,
            manusTaskId: input.manusTaskId,
            messageId: input.messageId,
          },
          changeSummary: "ACTION_PLAN produzido pelo agente e validado pelo SCP",
          contentHash,
          publishedAt: new Date(),
        },
      });
      documentId = existing.id;
      versionNumber = created.version;
    }
  } else {
    const created = await db.createMissionDocumentWithVersion({
      taskId: input.missionTaskId,
      ownerId: input.ownerId,
      canViewAll: false,
      typeKey: "ACTION_PLAN",
      documentKey: "ACTION_PLAN",
      title: "Plano de ação — " + mission.title,
      version: {
        content,
        state: "APPROVED",
        authorType: "AGENT",
        authorAgentId: input.authorAgentId,
        sourceDocumentVersionId: blueprintRecord.version.id,
        provenance: {
          origin: "MANUS_AGENT_ACTION_PLAN",
          authorizationMode: "VALIDATED_TR_SCOPE",
          authorizationBasis: "operator_approved_TR",
          sourceTRVersionId: trRecord.version.id,
          sourceTRVersionNumber: trRecord.version.version,
          sourceBlueprintVersionId: blueprintRecord.version.id,
          sourceBlueprintVersionNumber: blueprintRecord.version.version,
          taskId: input.sourceTaskId,
          manusTaskId: input.manusTaskId,
          messageId: input.messageId,
        },
        changeSummary: "ACTION_PLAN produzido pelo agente e validado pelo SCP",
        contentHash,
        publishedAt: new Date(),
      },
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
          "Retorne exatamente as propriedades do schema: schemaVersion, objective, expectedOutcome, tasks, globalRisks, reversibility, approvalRequired, approvalReason. Cada tarefa: id, title, description, dependsOn, proposedAgentId, agentRationale, estimatedCredits, creditEstimateBasis, acceptanceCriteria, risks, reversibility. acceptanceCriteria, reversibility, agentRationale, approvalReason e creditEstimateBasis devem ser strings não vazias; risks e dependsOn são arrays de strings; estimatedCredits é null.",
          "agentRationale deve explicar a sugestão sem fixar o executor: se proposedAgentId for null, informe que o despachante selecionará um agente elegível; se houver ID, informe que a elegibilidade será revalidada no despacho.",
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

  const rawContent = extractTextContent(response.choices?.[0]?.message?.content);
  const plan = await validateOrRepairActionPlan(
    rawContent,
    eligibleAgents.map((agent: any) => agent.agentId),
  );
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
