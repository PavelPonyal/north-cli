import { spawn } from "node:child_process";
import { access, chmod, mkdir, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const APP_NAME = "north";
const CLI_NAME = "north";
const PACKAGE_NAME = "@north/cli";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const cliEntry = join(repoRoot, "apps", "cli", "dist", "index.js");

await runCommand("npm", ["run", "build"], repoRoot);
await access(cliEntry);

const binDir = await resolveUserBinDir();
await mkdir(binDir, { recursive: true });

const executablePath = process.platform === "win32" ? join(binDir, `${CLI_NAME}.cmd`) : join(binDir, CLI_NAME);
const aliasPath = process.platform === "win32" ? join(binDir, "agentctl.cmd") : join(binDir, "agentctl");
const launcherModulePath = process.platform === "win32" ? join(binDir, `${CLI_NAME}-launcher.mjs`) : undefined;

if (launcherModulePath) {
  await writeFile(launcherModulePath, buildWindowsLauncherModule(cliEntry), "utf8");
}

const launcher = buildLauncher(cliEntry, launcherModulePath);
await writeFile(executablePath, launcher, "utf8");
await writeFile(aliasPath, launcher, "utf8");
await ensurePathContains(binDir);

if (process.platform !== "win32") {
  await chmod(executablePath, 0o755);
  await chmod(aliasPath, 0o755);
}

await saveInstallManifest({
  channel: "linked-workspace",
  installedAt: new Date().toISOString(),
  binaryName: CLI_NAME,
  packageName: PACKAGE_NAME,
  sourcePath: repoRoot,
  executablePath,
  updateCommand: `${CLI_NAME} update --apply`,
});

console.log(`${CLI_NAME} installed to ${executablePath}`);
console.log(`Source: ${repoRoot}`);
console.log(`Update with: ${CLI_NAME} update --apply`);

async function resolveUserBinDir() {
  if (process.platform === "win32") {
    const windowsAppsDir = join(
      process.env.LOCALAPPDATA ?? join(homedir(), "AppData", "Local"),
      "Microsoft",
      "WindowsApps",
    );
    try {
      await access(windowsAppsDir);
      return windowsAppsDir;
    } catch {
      return join(process.env.LOCALAPPDATA ?? join(homedir(), "AppData", "Local"), "North", "bin");
    }
  }

  return join(homedir(), ".local", "bin");
}

async function ensurePathContains(binDir) {
  if (process.platform !== "win32") {
    return;
  }

  const currentPath = process.env.PATH ?? "";
  if (
    currentPath
      .split(";")
      .map((entry) => entry.toLowerCase())
      .includes(binDir.toLowerCase())
  ) {
    return;
  }

  const powershellScript = `$target='${binDir.replace(/'/g, "''")}'; $current=[Environment]::GetEnvironmentVariable('Path','User'); if(-not $current){$current=''}; $parts=$current -split ';' | Where-Object { $_ }; if($parts -notcontains $target){ [Environment]::SetEnvironmentVariable('Path', (($parts + $target) -join ';'), 'User') }`;
  await runCommand("powershell", ["-NoProfile", "-Command", powershellScript], repoRoot);
}

function buildLauncher(entryPath, launcherModulePath) {
  if (process.platform === "win32") {
    const launcherFileName = launcherModulePath ? `"${join("%~dp0", `${CLI_NAME}-launcher.mjs`)}"` : `"${entryPath}"`;
    return `@echo off\r\nnode ${launcherFileName} %*\r\n`;
  }

  return `#!/usr/bin/env bash\nnode "${entryPath}" "$@"\n`;
}

function buildWindowsLauncherModule(entryPath) {
  return [
    `import { spawn } from "node:child_process";`,
    `const entryPath = ${JSON.stringify(entryPath)};`,
    `const child = spawn(process.execPath, [entryPath, ...process.argv.slice(2)], { stdio: "inherit", windowsHide: true });`,
    `child.on("exit", (code) => { process.exit(code ?? 0); });`,
    `child.on("error", (error) => { console.error(error instanceof Error ? error.message : String(error)); process.exit(1); });`,
    ``,
  ].join("\n");
}

async function saveInstallManifest(manifest) {
  const installFile = await resolveInstallFile();
  await mkdir(dirname(installFile), { recursive: true });
  await writeFile(installFile, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
}

async function resolveInstallFile() {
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
    return join(process.env.APPDATA ?? join(homedir(), "AppData", "Roaming"), APP_NAME);
  }

  if (process.platform === "darwin") {
    return join(homedir(), "Library", "Application Support", APP_NAME);
  }

  return join(process.env.XDG_CONFIG_HOME ?? join(homedir(), ".config"), APP_NAME);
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
