import { spawn } from "node:child_process";
import { access, chmod, mkdir, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";

import {
  CLI_NAME,
  CLI_PACKAGE_NAME,
  loadInstallManifest,
  saveInstallManifest,
  type InstallManifest,
} from "@north/agent-core";

export interface SelfUpdateResult {
  updated: boolean;
  message: string;
}

export async function installLinkedWorkspace(sourceRoot: string): Promise<InstallManifest> {
  const normalizedSourceRoot = resolve(sourceRoot);
  const entryPath = join(normalizedSourceRoot, "apps", "cli", "dist", "index.js");
  await access(entryPath);

  const binDir = await resolveUserBinDir();
  await mkdir(binDir, { recursive: true });

  const executablePath = process.platform === "win32" ? join(binDir, `${CLI_NAME}.cmd`) : join(binDir, CLI_NAME);
  const aliasPath = process.platform === "win32" ? join(binDir, "agentctl.cmd") : join(binDir, "agentctl");
  const launcherModulePath = process.platform === "win32" ? join(binDir, `${CLI_NAME}-launcher.mjs`) : undefined;

  if (launcherModulePath) {
    await writeFile(launcherModulePath, buildWindowsLauncherModule(entryPath), "utf8");
  }

  const launcher = buildLauncher(entryPath, launcherModulePath);
  await writeFile(executablePath, launcher, "utf8");
  await writeFile(aliasPath, launcher, "utf8");
  await ensurePathContains(binDir);

  if (process.platform !== "win32") {
    await chmod(executablePath, 0o755);
    await chmod(aliasPath, 0o755);
  }

  const manifest: InstallManifest = {
    channel: "linked-workspace",
    installedAt: new Date().toISOString(),
    binaryName: CLI_NAME,
    packageName: CLI_PACKAGE_NAME,
    sourcePath: normalizedSourceRoot,
    executablePath,
    updateCommand: `${CLI_NAME} update --apply`,
  };
  await saveInstallManifest(manifest);
  return manifest;
}

export async function applySelfUpdate(): Promise<SelfUpdateResult> {
  const manifest = await loadInstallManifest();
  if (!manifest) {
    return {
      updated: false,
      message: "No existing North install manifest was found.",
    };
  }

  if (manifest.channel === "linked-workspace" && manifest.sourcePath) {
    await runCommand("npm", ["install"], manifest.sourcePath);
    await runCommand("npm", ["run", "build"], manifest.sourcePath);
    await installLinkedWorkspace(manifest.sourcePath);
    return {
      updated: true,
      message: `North was rebuilt and relinked from ${manifest.sourcePath}.`,
    };
  }

  if (manifest.channel === "npm" && manifest.packageName) {
    const packageSpecifier = manifest.packageSpecifier ?? `${manifest.packageName}@latest`;
    const tarballPath = resolveTarballSpecifier(packageSpecifier);
    if (tarballPath) {
      await runCommand("npm", ["install", "-g", basename(tarballPath)], dirname(tarballPath));
    } else {
      await runCommand("npm", ["install", "-g", packageSpecifier], process.cwd());
    }
    return {
      updated: true,
      message: `North was updated from npm package ${packageSpecifier}.`,
    };
  }

  return {
    updated: false,
    message: "This install channel does not support automatic updates yet.",
  };
}

export async function resolveUserBinDir(): Promise<string> {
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

async function ensurePathContains(binDir: string): Promise<void> {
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
  await runCommand("powershell", ["-NoProfile", "-Command", powershellScript], process.cwd());
}

function buildLauncher(entryPath: string, launcherModulePath?: string): string {
  if (process.platform === "win32") {
    const launcherFileName = launcherModulePath ? `"${join("%~dp0", CLI_NAME + "-launcher.mjs")}"` : `"${entryPath}"`;
    return `@echo off\r\nnode ${launcherFileName} %*\r\n`;
  }

  return `#!/usr/bin/env bash\nnode "${entryPath}" "$@"\n`;
}

function buildWindowsLauncherModule(entryPath: string): string {
  return [
    `import { spawn } from "node:child_process";`,
    `const entryPath = ${JSON.stringify(entryPath)};`,
    `const child = spawn(process.execPath, [entryPath, ...process.argv.slice(2)], { stdio: "inherit", windowsHide: true });`,
    `child.on("exit", (code) => { process.exit(code ?? 0); });`,
    `child.on("error", (error) => { console.error(error instanceof Error ? error.message : String(error)); process.exit(1); });`,
    ``,
  ].join("\n");
}

async function runCommand(command: string, args: string[], commandCwd: string): Promise<void> {
  const useWindowsShell = process.platform === "win32" && command !== "powershell";
  const executable =
    process.platform === "win32" && !useWindowsShell && command === "powershell"
      ? "powershell.exe"
      : useWindowsShell
        ? process.env.ComSpec ?? "cmd.exe"
        : command;
  const childArgs = useWindowsShell ? ["/d", "/s", "/c", [command, ...args].map(quoteWindowsArg).join(" ")] : args;
  await new Promise<void>((resolvePromise, rejectPromise) => {
    const child = spawn(executable, childArgs, {
      cwd: commandCwd,
      stdio: "inherit",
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

function quoteWindowsArg(value: string): string {
  if (!value.length) {
    return '""';
  }

  if (!/[\s"]/u.test(value)) {
    return value;
  }

  return `"${value.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/g, "$1$1")}"`;
}

function resolveTarballSpecifier(specifier: string): string | null {
  if (specifier.startsWith("file:")) {
    const filePath = specifier.slice("file:".length);
    return filePath.endsWith(".tgz") ? filePath : null;
  }

  return specifier.endsWith(".tgz") ? specifier : null;
}

export function detectMonorepoRootFromCliFile(filePath: string): string {
  return resolve(dirname(filePath), "..", "..", "..");
}
