import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createHash } from "node:crypto";
import { ENV } from "./_core/env";

const BUCKET_NAME = "sofia-controlpanel-artifacts";
const SIGNED_URL_TTL_SECONDS = 15 * 60;
const REPORT_FILE_NAME = "consolidated-report.md";

let storageClient: SupabaseClient | undefined;

function hasStorageCredentials() {
  return Boolean(ENV.supabaseUrl.trim() && ENV.supabaseStorageKey.trim());
}

function getStorage() {
  const rawUrl = ENV.supabaseUrl.trim();
  const key = ENV.supabaseStorageKey.trim();
  if (!rawUrl || !key) {
    throw new Error("Configure SUPABASE_URL e uma chave server-side do Supabase no ambiente do ControlPanel.");
  }

  // O conector REST pode fornecer a URL terminada em /rest/v1; o SDK Storage requer a raiz do projeto.
  const baseUrl = rawUrl.replace(/\/rest\/v1\/?$/i, "").replace(/\/+$/, "");
  if (!storageClient) {
    storageClient = createClient(baseUrl, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }
  return storageClient.storage.from(BUCKET_NAME);
}

function reportPath(taskId: number) {
  if (!Number.isSafeInteger(taskId) || taskId <= 0) {
    throw new Error("ID de tarefa inválido para armazenamento do relatório.");
  }
  return `tasks/${taskId}/${REPORT_FILE_NAME}`;
}

async function createDownloadUrl(storage: ReturnType<typeof getStorage>, path: string) {
  const { data, error } = await storage.createSignedUrl(path, SIGNED_URL_TTL_SECONDS);
  if (error || !data?.signedUrl) {
    throw new Error(`Não foi possível gerar um link privado para o relatório${error?.message ? `: ${error.message}` : "."}`);
  }
  return data.signedUrl;
}

export async function uploadConsolidatedTaskReport(taskId: number, content: string) {
  const path = reportPath(taskId);
  const storage = getStorage();
  const { error } = await storage.upload(path, Buffer.from(content, "utf8"), {
    contentType: "text/markdown",
    cacheControl: "3600",
    upsert: true,
  });
  if (error) {
    throw new Error(`Não foi possível enviar o relatório ao bucket privado: ${error.message}`);
  }

  return {
    content,
    downloadUrl: await createDownloadUrl(storage, path),
  };
}

export async function getConsolidatedTaskReport(taskId: number) {
  if (!hasStorageCredentials()) return null;

  const path = reportPath(taskId);
  const storage = getStorage();
  const { data, error } = await storage.download(path);
  if (error) {
    const message = error.message ?? "";
    if (error.statusCode === "404" && /object not found/i.test(message)) return null;
    throw new Error(`Não foi possível ler o relatório no Supabase Storage: ${message || error.name}`);
  }
  if (!data) return null;

  return {
    content: await data.text(),
    downloadUrl: await createDownloadUrl(storage, path),
  };
}



export type TaskArtifactUploadInput = {
  ownerId: number;
  taskId: number;
  filename: string;
  contentType: string;
  data: Buffer;
  sourceFileUid?: string | null;
  sourceVersionUid?: string | null;
  sourceMessageId?: string | null;
  sourcePath?: string | null;
};

const TASK_ARTIFACT_MAX_BYTES = 20 * 1024 * 1024;

function taskArtifactsPrefix(ownerId: number, taskId: number) {
  if (!Number.isSafeInteger(ownerId) || ownerId <= 0 || !Number.isSafeInteger(taskId) || taskId <= 0) {
    throw new Error("Proprietário ou tarefa inválidos para armazenamento de artefatos.");
  }
  return "users/" + ownerId + "/tasks/" + taskId + "/artifacts";
}

function safeArtifactName(value: string) {
  const normalized = value.normalize("NFKC")
    .replace(/[\/\\]/g, "_")
    .replace(/[^A-Za-z0-9._-]/g, "_")
    .replace(/^\.+/, "")
    .slice(0, 160);
  return normalized || "artifact.bin";
}

function safeArtifactId(value: string) {
  return value.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 100) || "unknown";
}

export function buildTaskArtifactStorageReference(input: TaskArtifactUploadInput) {
  const prefix = taskArtifactsPrefix(input.ownerId, input.taskId);
  const filename = safeArtifactName(input.filename);
  const contentHash = createHash("sha256").update(input.data).digest("hex");
  const identity = input.sourceFileUid
    ? "manus_" + safeArtifactId(input.sourceFileUid) + "_" + safeArtifactId(input.sourceVersionUid || contentHash)
    : "sha256_" + contentHash;
  return {
    path: prefix + "/" + identity + "__" + filename,
    filename,
    contentHash,
  };
}

export type MissionDocumentStorageInput = {
  ownerId: number;
  taskId: number;
  documentKey: string;
  content: string;
  contentType?: string;
};

function safeDocumentKey(value: string) {
  const normalized = value.normalize("NFKC")
    .replace(/[^A-Za-z0-9._-]/g, "_")
    .replace(/^\.+/, "")
    .slice(0, 120);
  return normalized || "document";
}

/**
 * Persists every immutable mission-document version in private Storage.
 * The content hash makes the object path deterministic and the object immutable.
 * Database rows remain the searchable metadata/index and retain a cache for gates.
 */
export async function uploadMissionDocumentVersion(input: MissionDocumentStorageInput) {
  if (!Number.isSafeInteger(input.ownerId) || input.ownerId <= 0
    || !Number.isSafeInteger(input.taskId) || input.taskId <= 0) {
    throw new Error("Proprietário ou missão inválidos para armazenamento documental.");
  }

  const bytes = Buffer.from(input.content, "utf8");
  const contentHash = createHash("sha256").update(bytes).digest("hex");
  const extension = input.contentType === "application/json" ? "json" : "md";
  const folder = `users/${input.ownerId}/tasks/${input.taskId}/documents/${safeDocumentKey(input.documentKey)}`;
  const filename = `sha256_${contentHash}.${extension}`;
  const path = `${folder}/${filename}`;
  const storage = getStorage();

  const existing = await storage.list(folder, { search: filename, limit: 5 });
  if (existing.error) {
    throw new Error("Não foi possível verificar a versão documental no Supabase Storage: " + existing.error.message);
  }
  if ((existing.data || []).some((item) => item.name === filename)) {
    const { data, error } = await storage.download(path);
    if (error || !data) {
      throw new Error("A versão documental existe, mas não pôde ser relida do Supabase Storage: " + (error?.message || "objeto ausente"));
    }
    const actualHash = createHash("sha256").update(Buffer.from(await data.arrayBuffer())).digest("hex");
    if (actualHash !== contentHash) {
      throw new Error("SHA-256 da versão documental relida do Storage não corresponde ao conteúdo original.");
    }
    return { path, contentHash, sizeBytes: bytes.byteLength, alreadyExists: true };
  }

  const { error } = await storage.upload(path, bytes, {
    contentType: input.contentType || "text/markdown",
    cacheControl: "3600",
    upsert: false,
    metadata: {
      ownerId: input.ownerId,
      taskId: input.taskId,
      documentKey: input.documentKey,
      contentHash,
      source: "sofia-mission-document",
    },
  });
  if (error) {
    const retry = await storage.list(folder, { search: filename, limit: 5 });
    if (!retry.error && (retry.data || []).some((item) => item.name === filename)) {
      const { data, error: readError } = await storage.download(path);
      if (!readError && data) {
        const actualHash = createHash("sha256").update(Buffer.from(await data.arrayBuffer())).digest("hex");
        if (actualHash === contentHash) {
          return { path, contentHash, sizeBytes: bytes.byteLength, alreadyExists: true };
        }
      }
    }
    throw new Error("Não foi possível persistir a versão documental no Supabase Storage: " + error.message);
  }

  const { data, error: verifyError } = await storage.download(path);
  if (verifyError || !data) {
    throw new Error("Não foi possível confirmar a versão documental no Supabase Storage: " + (verifyError?.message || "objeto ausente"));
  }
  const actualHash = createHash("sha256").update(Buffer.from(await data.arrayBuffer())).digest("hex");
  if (actualHash !== contentHash) {
    throw new Error("SHA-256 da versão documental persistida no Storage não corresponde ao conteúdo original.");
  }
  return { path, contentHash, sizeBytes: bytes.byteLength, alreadyExists: false };
}

async function verifyTaskArtifactStorage(
  storage: ReturnType<typeof getStorage>,
  path: string,
  expectedHash: string,
) {
  const { data, error } = await storage.download(path);
  if (error || !data) {
    throw new Error("Não foi possível reler o artefato após o upload no Supabase Storage: " + (error?.message || "objeto ausente"));
  }
  const actualHash = createHash("sha256").update(Buffer.from(await data.arrayBuffer())).digest("hex");
  if (actualHash !== expectedHash) {
    throw new Error("SHA-256 do artefato relido do Supabase Storage não corresponde ao conteúdo original.");
  }
}

/** Stores a Manus output in the private task directory. The path is always server-derived. */
export async function uploadTaskArtifact(input: TaskArtifactUploadInput) {
  if (input.data.byteLength > TASK_ARTIFACT_MAX_BYTES) {
    throw new Error("Arquivo excede o limite atual de 20 MB (" + input.data.byteLength + " bytes).");
  }
  const storage = getStorage();
  const reference = buildTaskArtifactStorageReference(input);
  const { path, filename, contentHash } = reference;
  const prefix = taskArtifactsPrefix(input.ownerId, input.taskId);
  const objectName = path.slice(prefix.length + 1);

  const existing = await storage.list(prefix, { search: objectName, limit: 5 });
  if (existing.error) {
    throw new Error("Não foi possível verificar a existência do artefato: " + existing.error.message);
  }
  if ((existing.data || []).some((item) => item.name === objectName)) {
    await verifyTaskArtifactStorage(storage, path, contentHash);
    return { path, filename, sizeBytes: input.data.byteLength, contentHash, alreadyExists: true };
  }

  const { error } = await storage.upload(path, input.data, {
    contentType: input.contentType || "application/octet-stream",
    cacheControl: "3600",
    upsert: false,
    metadata: {
      originalFilename: input.filename.slice(0, 255),
      contentType: input.contentType || "application/octet-stream",
      source: "manus",
      sourceFileUid: input.sourceFileUid || null,
      sourceVersionUid: input.sourceVersionUid || null,
      sourceMessageId: input.sourceMessageId || null,
      sourcePath: input.sourcePath || null,
      sha256: contentHash,
      ownerId: input.ownerId,
      taskId: input.taskId,
    },
  });
  if (error) {
    const retryCheck = await storage.list(prefix, { search: objectName, limit: 5 });
    if (!retryCheck.error && (retryCheck.data || []).some((item) => item.name === objectName)) {
      await verifyTaskArtifactStorage(storage, path, contentHash);
      return { path, filename, sizeBytes: input.data.byteLength, contentHash, alreadyExists: true };
    }
    throw new Error("Não foi possível persistir o artefato no Supabase Storage: " + error.message);
  }

  await verifyTaskArtifactStorage(storage, path, contentHash);
  return { path, filename, sizeBytes: input.data.byteLength, contentHash, alreadyExists: false };
}

/** Lists only the owner's artifacts for the requested task and returns short-lived private download URLs. */
export async function listTaskArtifacts(taskId: number, ownerId: number) {
  const storage = getStorage();
  const prefix = taskArtifactsPrefix(ownerId, taskId);
  const { data, error } = await storage.list(prefix, {
    limit: 1000,
    sortBy: { column: "created_at", order: "desc" },
  });
  if (error) throw new Error("Não foi possível listar os artefatos da tarefa: " + error.message);

  const files = (data || []).filter((item) => item.id && item.name);
  return Promise.all(files.map(async (item) => {
    const path = prefix + "/" + item.name;
    const [{ data: download, error: downloadError }, { data: preview, error: previewError }] = await Promise.all([
      storage.createSignedUrl(path, SIGNED_URL_TTL_SECONDS, { download: true }),
      storage.createSignedUrl(path, SIGNED_URL_TTL_SECONDS),
    ]);
    if (downloadError || !download?.signedUrl) {
      throw new Error("Não foi possível gerar link privado para baixar " + item.name + ": " + (downloadError?.message || "URL ausente"));
    }
    if (previewError || !preview?.signedUrl) {
      throw new Error("Não foi possível gerar link privado para visualizar " + item.name + ": " + (previewError?.message || "URL ausente"));
    }
    const metadata = (item.metadata || {}) as Record<string, unknown>;
    const separatorIndex = item.name.lastIndexOf("__");
    const readableStorageName = separatorIndex >= 0 ? item.name.slice(separatorIndex + 2) : item.name;
    return {
      filename: typeof metadata.originalFilename === "string" ? metadata.originalFilename : readableStorageName,
      storagePath: path,
      contentType: typeof metadata.contentType === "string" ? metadata.contentType : String(metadata.mimetype || "application/octet-stream"),
      sizeBytes: Number(metadata.size ?? 0),
      createdAt: item.created_at || item.updated_at || null,
      downloadUrl: download.signedUrl,
      previewUrl: preview.signedUrl,
    };
  }));
}
