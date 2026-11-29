import { createHash } from "node:crypto";
import { ENV } from "./_core/env";
import * as db from "./db";

type MirrorTask = {
  id: number;
  missionKey?: string | null;
  githubPath?: string | null;
  title: string;
  description?: string | null;
  statusId: number;
  priorityId: number;
  parentTaskId?: number | null;
  dueDate?: Date | null;
  createdBy: number;
  creatorType?: string | null;
  creatorName?: string | null;
  creatorEmail?: string | null;
};

type MirrorResult = {
  status: "synced" | "not_configured" | "failed";
  missionKey: string;
  path: string;
  sha?: string;
  error?: string;
};

function missionKeyFor(task: MirrorTask) {
  return task.missionKey || `SCP-TASK-${String(task.id).padStart(6, "0")}`;
}

function pathFor(task: MirrorTask, missionKey: string) {
  const configuredPath = task.githubPath?.replace(/^missions\//, "SCP/missions/");
  return configuredPath || `SCP/missions/${missionKey}.md`;
}

function markdownValue(value: unknown) {
  return String(value ?? "").replace(/\r?\n/g, " ").replace(/\|/g, "\\|").trim();
}

function missionMarkdown(task: MirrorTask, missionKey: string) {
  const creator = task.creatorType === "system"
    ? "system"
    : task.creatorEmail || task.creatorName || `user:${task.createdBy}`;
  const dueDate = task.dueDate ? new Date(task.dueDate).toISOString() : "";

  return `# ${markdownValue(task.title)}

> Espelho operacional do SofiaControlPanel. A fonte executável é o registro da tarefa no Supabase; este arquivo é a fonte versionada de proveniência e contexto.

## Metadata

| Campo | Valor |
| --- | --- |
| missionKey | ${missionKey} |
| taskId | ${task.id} |
| source | SofiaControlPanel interface |
| creator | ${markdownValue(creator)} |
| creatorType | ${markdownValue(task.creatorType || "user")} |
| statusId | ${task.statusId} |
| priorityId | ${task.priorityId} |
| parentTaskId | ${task.parentTaskId ?? ""} |
| dueDate | ${dueDate} |

## Description

${task.description || "Sem descrição fornecida."}

## Synchronization contract

- Supabase task ID: \`${task.id}\`
- GitHub path: \`${pathFor(task, missionKey)}\`
- Alterações de execução e status devem ser persistidas no Supabase e espelhadas neste arquivo.
- Alterações manuais neste arquivo não executam a missão automaticamente.
`;
}

async function githubRequest<T>(url: string, init: RequestInit): Promise<{ response: Response; body: T | null }> {
  const response = await fetch(url, {
    ...init,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${ENV.githubPat}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });
  const text = await response.text();
  let body: T | null = null;
  if (text) {
    try {
      body = JSON.parse(text) as T;
    } catch {
      body = null;
    }
  }
  return { response, body };
}


export type MissionDocumentsMirrorResult = {
  status: "synced" | "not_configured" | "failed";
  count: number;
  errors: string[];
};

function missionDocumentMarkdown(document: any, version: any) {
  const metadata = [
    ["documentKey", document.documentKey],
    ["type", document.typeKey],
    ["version", version.version],
    ["state", version.state],
    ["authorType", version.authorType],
    ["authorAgentId", version.authorAgentId ?? ""],
    ["sourceDocumentVersionId", version.sourceDocumentVersionId ?? ""],
    ["contentHash", version.contentHash ?? ""],
    ["publishedAt", version.publishedAt ? new Date(version.publishedAt).toISOString() : ""],
  ];
  return `# ${markdownValue(document.title)}

> Documento versionado da missão ${document.taskId}. O conteúdo-fonte e o histórico de versões permanecem no Supabase; este arquivo é o espelho versionado no GitHub.

## Metadata

| Campo | Valor |
| --- | --- |
${metadata.map(([key, value]) => `| ${markdownValue(key)} | ${markdownValue(value)} |`).join("\n")}

## Content

${version.content || ""}
`;
}

export type TaskArtifactMirrorResult = {
  status: "synced" | "not_configured" | "failed";
  path: string;
  sha?: string;
  error?: string;
};

/**
 * Mirrors the exact binary bytes of a task artifact to the mission's GitHub archive.
 * The storage path is accepted only when it matches the server-derived task prefix.
 */
export async function mirrorTaskArtifactToGitHub(
  taskId: number,
  storagePath: string,
  data: Buffer,
  expectedSha256: string,
): Promise<TaskArtifactMirrorResult> {
  if (!ENV.githubPat) {
    return { status: "not_configured", path: "", error: "GITHUB_PAT não configurado no Render." };
  }
  const task = await db.getTaskById(taskId);
  if (!task) return { status: "failed", path: "", error: `Missão ${taskId} não encontrada.` };

  const ownerId = Number((task as any).ownerUserId ?? task.createdBy);
  const expectedPrefix = `users/${ownerId}/tasks/${taskId}/artifacts/`;
  if (!Number.isSafeInteger(ownerId) || ownerId <= 0 || !storagePath.startsWith(expectedPrefix)) {
    return { status: "failed", path: "", error: "Caminho do artefato não corresponde ao proprietário/tarefa." };
  }
  const objectName = storagePath.slice(expectedPrefix.length);
  if (!objectName || objectName.includes("/") || objectName === "." || objectName === "..") {
    return { status: "failed", path: "", error: "Nome de objeto inválido para espelhamento GitHub." };
  }
  const actualHash = createHash("sha256").update(data).digest("hex");
  if (actualHash !== expectedSha256) {
    return { status: "failed", path: "", error: "SHA-256 do artefato diverge do objeto persistido no Storage." };
  }

  const missionRootId = await db.getMissionRootTaskId(taskId);
  if (missionRootId == null) return { status: "failed", path: "", error: `Missão raiz não encontrada para ${taskId}.` };
  const rootTask = missionRootId === task.id ? task : await db.getTaskById(missionRootId);
  if (!rootTask) return { status: "failed", path: "", error: `Missão raiz ${missionRootId} não encontrada.` };

  const missionKey = missionKeyFor(rootTask as MirrorTask);
  const path = `SCP/missions/${missionKey}/artifacts/${objectName}`;
  const baseUrl = `https://api.github.com/repos/${encodeURIComponent(ENV.githubOwner)}/${encodeURIComponent(ENV.githubRepo)}/contents/${path.split("/").map(encodeURIComponent).join("/")}`;
  const content = data.toString("base64");

  try {
    const current = await githubRequest<{ sha?: string; content?: string }>(
      `${baseUrl}?ref=${encodeURIComponent(ENV.githubBranch)}`,
      { method: "GET" },
    );
    if (!current.response.ok && current.response.status !== 404) {
      return { status: "failed", path, error: `GET GitHub HTTP ${current.response.status}` };
    }
    const existingSha = current.response.ok ? current.body?.sha : undefined;
    if (existingSha) {
      let existingContent = current.body?.content?.replace(/\\s/g, "");
      if (!existingContent) {
        const blob = await githubRequest<{ content?: string; encoding?: string }>(
          `https://api.github.com/repos/${encodeURIComponent(ENV.githubOwner)}/${encodeURIComponent(ENV.githubRepo)}/git/blobs/${encodeURIComponent(existingSha)}`,
          { method: "GET" },
        );
        if (!blob.response.ok) {
          return { status: "failed", path, error: `Não foi possível verificar o blob GitHub existente (HTTP ${blob.response.status}).` };
        }
        existingContent = blob.body?.encoding === "base64" ? blob.body.content?.replace(/\\s/g, "") : undefined;
      }
      if (existingContent === content) {
        return { status: "synced", path, sha: existingSha };
      }
    }

    const result = await githubRequest<{ content?: { sha?: string }; commit?: { sha?: string } }>(baseUrl, {
      method: "PUT",
      body: JSON.stringify({
        message: `chore(mission): preserve artifact ${missionKey}/${objectName}`,
        content,
        branch: ENV.githubBranch,
        ...(existingSha ? { sha: existingSha } : {}),
      }),
    });
    if (!result.response.ok) {
      const detail = result.body ? JSON.stringify(result.body) : `HTTP ${result.response.status}`;
      return { status: "failed", path, error: detail.slice(0, 1000) };
    }

    const blobSha = result.body?.content?.sha;
    if (!blobSha) {
      return { status: "failed", path, error: "GitHub não retornou o SHA do blob do artefato persistido." };
    }
    const verification = await githubRequest<{ content?: string; encoding?: string }>(
      `https://api.github.com/repos/${encodeURIComponent(ENV.githubOwner)}/${encodeURIComponent(ENV.githubRepo)}/git/blobs/${encodeURIComponent(blobSha)}`,
      { method: "GET" },
    );
    const verifiedContent = verification.body?.encoding === "base64"
      ? verification.body.content?.replace(/\\s/g, "")
      : undefined;
    if (!verification.response.ok || verifiedContent !== content) {
      return {
        status: "failed",
        path,
        error: verification.response.ok
          ? "SHA-256 não pôde ser confirmado: bytes recuperados do GitHub divergem do original."
          : `Não foi possível reler o blob recém-gravado no GitHub (HTTP ${verification.response.status}).`,
      };
    }
    return { status: "synced", path, sha: blobSha };
  } catch (error) {
    return {
      status: "failed",
      path,
      error: error instanceof Error ? error.message : "Falha desconhecida ao espelhar artefato no GitHub.",
    };
  }
}

/** Mirrors mission metadata and every latest document version, then records combined sync state. */
export async function mirrorMissionToGitHub(taskId: number, taskOverride?: MirrorTask) {
  const task = taskOverride ?? await db.getTaskById(taskId);
  if (!task) throw new Error(`Missão ${taskId} não encontrada para espelhamento.`);
  const taskMirror = await mirrorTaskToGitHub(task);
  let documentMirror: MissionDocumentsMirrorResult;
  try {
    documentMirror = await mirrorMissionDocumentsToGitHub(taskId, task.createdBy);
  } catch (error) {
    documentMirror = {
      status: "failed",
      count: 0,
      errors: [error instanceof Error ? error.message : "Falha desconhecida ao espelhar documentos."],
    };
  }
  const status = taskMirror.status === "failed" || documentMirror.status === "failed"
    ? "failed"
    : taskMirror.status === "not_configured" || documentMirror.status === "not_configured"
      ? "not_configured"
      : "synced";
  const errors = [taskMirror.error, ...documentMirror.errors].filter(Boolean);
  await db.updateTaskGitHubSync(taskId, {
    missionKey: taskMirror.missionKey,
    githubPath: taskMirror.path,
    githubSha: taskMirror.sha,
    githubSyncStatus: status,
    githubSyncError: errors.length ? errors.join("; ").slice(0, 1000) : null,
  });
  return {
    ...taskMirror,
    status,
    error: errors.length ? errors.join("; ").slice(0, 1000) : undefined,
    mirroredDocumentCount: documentMirror.count,
  };
}

/** Mirrors the latest version of every mission artifact without copying secrets. */
export async function mirrorMissionDocumentsToGitHub(taskId: number, ownerId?: number): Promise<MissionDocumentsMirrorResult> {
  if (!ENV.githubPat) {
    return { status: "not_configured", count: 0, errors: ["GITHUB_PAT não configurado no Render."] };
  }
  const task = await db.getTaskById(taskId);
  if (!task) return { status: "failed", count: 0, errors: [`Missão ${taskId} não encontrada.`] };
  const missionRootId = await db.getMissionRootTaskId(taskId);
  if (missionRootId == null) return { status: "failed", count: 0, errors: [`Missão raiz não encontrada para ${taskId}.`] };
  const rootTask = missionRootId === task.id ? task : await db.getTaskById(missionRootId);
  if (!rootTask) return { status: "failed", count: 0, errors: [`Missão raiz ${missionRootId} não encontrada.`] };
  const documents = await db.getMissionDocumentsForTask(missionRootId, ownerId ?? rootTask.createdBy, false);
  const missionKey = missionKeyFor(rootTask);
  const errors: string[] = [];
  let count = 0;

  for (const document of documents as any[]) {
    if (!document.latestVersion) continue;
    const stored = await db.getMissionDocumentVersionForTask(
      missionRootId,
      document.id,
      document.latestVersion.version,
      ownerId ?? rootTask.createdBy,
      false,
    );
    if (!stored?.version) continue;

    const safeDocumentKey = String(document.documentKey).replace(/[^A-Za-z0-9_-]/g, "_");
    const path = `SCP/missions/${missionKey}/documents/${safeDocumentKey}.md`;
    const baseUrl = `https://api.github.com/repos/${encodeURIComponent(ENV.githubOwner)}/${encodeURIComponent(ENV.githubRepo)}/contents/${path.split("/").map(encodeURIComponent).join("/")}`;
    const markdown = missionDocumentMarkdown(document, stored.version);
    const content = Buffer.from(markdown, "utf8").toString("base64");

    try {
      const current = await githubRequest<{ sha?: string; content?: string; encoding?: string }>(
        `${baseUrl}?ref=${encodeURIComponent(ENV.githubBranch)}`,
        { method: "GET" },
      );
      if (current.response.ok && current.body?.content) {
        const existing = Buffer.from(current.body.content.replace(/\s/g, ""), "base64").toString("utf8");
        if (existing === markdown) {
          count += 1;
          continue;
        }
      } else if (!current.response.ok && current.response.status !== 404) {
        errors.push(`${safeDocumentKey}: GET GitHub HTTP ${current.response.status}`);
        continue;
      }

      const result = await githubRequest<{ content?: { sha?: string }; commit?: { sha?: string } }>(baseUrl, {
        method: "PUT",
        body: JSON.stringify({
          message: `docs(mission): mirror ${missionKey} ${safeDocumentKey} v${stored.version.version}`,
          content,
          branch: ENV.githubBranch,
          ...(current.response.ok && current.body?.sha ? { sha: current.body.sha } : {}),
        }),
      });
      if (!result.response.ok) {
        const detail = result.body ? JSON.stringify(result.body) : `HTTP ${result.response.status}`;
        errors.push(`${safeDocumentKey}: ${detail.slice(0, 500)}`);
        continue;
      }
      count += 1;
    } catch (error) {
      errors.push(`${safeDocumentKey}: ${error instanceof Error ? error.message : "falha desconhecida"}`);
    }
  }

  return { status: errors.length ? "failed" : "synced", count, errors };
}

export async function mirrorTaskToGitHub(task: MirrorTask): Promise<MirrorResult> {
  const missionKey = missionKeyFor(task);
  const path = pathFor(task, missionKey);

  if (!ENV.githubPat) {
    return { status: "not_configured", missionKey, path, error: "GITHUB_PAT não configurado no Render." };
  }

  const baseUrl = `https://api.github.com/repos/${encodeURIComponent(ENV.githubOwner)}/${encodeURIComponent(ENV.githubRepo)}/contents/${path.split("/").map(encodeURIComponent).join("/")}`;
  try {
    const markdown = missionMarkdown(task, missionKey);
    const current = await githubRequest<{ sha?: string; content?: string; encoding?: string }>(`${baseUrl}?ref=${encodeURIComponent(ENV.githubBranch)}`, {
      method: "GET",
    });
    if (current.response.ok && current.body?.content) {
      const existing = Buffer.from(current.body.content.replace(/\s/g, ""), "base64").toString("utf8");
      if (existing === markdown) {
        return { status: "synced", missionKey, path, sha: current.body.sha };
      }
    } else if (!current.response.ok && current.response.status !== 404) {
      return { status: "failed", missionKey, path, error: `GET GitHub HTTP ${current.response.status}` };
    }
    const currentSha = current.response.ok ? current.body?.sha : undefined;
    const result = await githubRequest<{ content?: { sha?: string }; commit?: { sha?: string } }>(baseUrl, {
      method: "PUT",
      body: JSON.stringify({
        message: `docs(mission): mirror ${missionKey}`,
        content: Buffer.from(markdown, "utf8").toString("base64"),
        branch: ENV.githubBranch,
        ...(currentSha ? { sha: currentSha } : {}),
      }),
    });

    if (!result.response.ok) {
      const detail = result.body ? JSON.stringify(result.body) : `HTTP ${result.response.status}`;
      return { status: "failed", missionKey, path, error: detail.slice(0, 1000) };
    }

    return {
      status: "synced",
      missionKey,
      path,
      sha: result.body?.content?.sha || result.body?.commit?.sha,
    };
  } catch (error) {
    return {
      status: "failed",
      missionKey,
      path,
      error: error instanceof Error ? error.message : "Falha desconhecida ao espelhar missão no GitHub.",
    };
  }
}
