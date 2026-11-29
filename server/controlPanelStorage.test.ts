import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildTaskArtifactStorageReference } from "./controlPanelStorage";

describe("buildTaskArtifactStorageReference", () => {
  it("creates a deterministic private path scoped to the owner and task", () => {
    const data = Buffer.from("png-data");
    const reference = buildTaskArtifactStorageReference({
      ownerId: 7360,
      taskId: 63,
      filename: "infografico.png",
      contentType: "image/png",
      data,
      sourceFileUid: "file-63",
      sourceVersionUid: "version-1",
    });

    expect(reference.path).toBe(
      "users/7360/tasks/63/artifacts/manus_file-63_version-1__infografico.png",
    );
    expect(reference.filename).toBe("infografico.png");
    expect(reference.contentHash).toBe(createHash("sha256").update(data).digest("hex"));
  });
});
