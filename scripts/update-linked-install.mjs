import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { homedir } from "node:os";
import { spawn } from "node:child_process";

const installFile = resolveInstallFile();
const manifest = JSON.parse(await readFile(installFile, "utf8"));

if (manifest.channel !== "linked-workspace" || !manifest.sourcePath) {
  throw new Error("Only linked-workspace installs are supported by this updater.");
}

await runCommand("npm", ["install"], manifest.sourcePath);
await runCommand("npm", ["run", "build"], manifest.sourcePath);
await runCommand("node", ["scripts/install-local.mjs"], manifest.sourcePath);

console.log(`North updated from ${manifest.sourcePath}`);

function resolveInstallFile() {
  const rootDir = resolveRootDir();
  return join(rootDir, "state", "install.json");
}

function resolveRootDir() {
  if (process.env.NORTH_HOME) {
    return process.env.NORTH_HOME;
  }

  if (process.env.AGENTCTL_HOME) {
    return process.env.AGENTCTL_HOME;
  }

  if (process.platform === "win32") {
    return join(process.env.APPDATA ?? join(homedir(), "AppData", "Roaming"), "north");
  }

  if (process.platform === "darwin") {
    return join(homedir(), "Library", "Application Support", "north");
  }

  return join(process.env.XDG_CONFIG_HOME ?? join(homedir(), ".config"), "north");
}

async function runCommand(command, args, commandCwd) {
  const useShell = process.platform === "win32" && command !== "powershell";
  const executable = process.platform === "win32" && !useShell && command === "powershell" ? "powershell.exe" : command;
  await new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(executable, args, {
      cwd: commandCwd,
      stdio: "inherit",
      shell: useShell,
      windowsHide: true,
    });

    child.on("error", rejectPromise);
    child.on("exit", (code) => {
      if (code === 0) {
        resolvePromise();
        return;
      }

      rejectPromise(new Error(`${command} ${args.join(" ")} failed with exit code ${code ?? "unknown"}`));
    });
  });
}
