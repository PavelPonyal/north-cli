import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { PatchEngine, evaluateHttpRequest, evaluateShellCommand, evaluateWorkspaceMutation } from "../src/index.js";

describe("PatchEngine", () => {
  afterEach(() => {
    delete process.env.NORTH_HOME;
  });

  it("applies a patch and undoes it", async () => {
    const workspaceRoot = await mkdtemp(join(tmpdir(), "north-workspace-"));
    process.env.NORTH_HOME = await mkdtemp(join(tmpdir(), "north-home-"));

    const targetFile = join(workspaceRoot, "sample.txt");
    await writeFile(targetFile, "before\n", "utf8");

    const engine = new PatchEngine();
    const result = await engine.apply(workspaceRoot, [
      {
        filePath: "sample.txt",
        updatedContent: "after\n",
      },
    ]);

    expect(result.operationId).toBeTruthy();
    expect(result.diffs[0]?.diff).toContain("after");
    expect(await readFile(targetFile, "utf8")).toBe("after\n");

    await engine.undo(workspaceRoot, result.operationId);
    expect(await readFile(targetFile, "utf8")).toBe("before\n");
  });
});

describe("policy guards", () => {
  it("blocks writes outside the workspace", () => {
    const decision = evaluateWorkspaceMutation("C:/repo", "C:/other/file.txt");
    expect(decision.allowed).toBe(false);
    expect(decision.requiresConfirmation).toBe(true);
  });

  it("blocks high-risk shell commands", () => {
    const decision = evaluateShellCommand("git reset --hard HEAD~1");
    expect(decision.allowed).toBe(false);
  });

  it("requires confirmation for mutating HTTP verbs", () => {
    const decision = evaluateHttpRequest("POST");
    expect(decision.allowed).toBe(false);
  });
});
