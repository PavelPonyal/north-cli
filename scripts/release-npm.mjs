import { spawn } from "node:child_process";
import { cp, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { build } from "esbuild";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const releaseRoot = join(repoRoot, "dist", "npm");
const packDir = join(repoRoot, "dist", "release");
const internalPackages = new Set(["@north/agent-core", "@north/provider-layer"]);

export async function createNpmRelease() {
  const rootPackage = JSON.parse(await readFile(join(repoRoot, "package.json"), "utf8"));
  const cliPackage = JSON.parse(await readFile(join(repoRoot, "apps", "cli", "package.json"), "utf8"));
  const agentCorePackage = JSON.parse(await readFile(join(repoRoot, "packages", "agent-core", "package.json"), "utf8"));
  const providerLayerPackage = JSON.parse(await readFile(join(repoRoot, "packages", "provider-layer", "package.json"), "utf8"));

  await runCommand("npm", ["run", "build"], repoRoot);

  const dependencies = mergeDependencyMaps(
    cliPackage.dependencies ?? {},
    agentCorePackage.dependencies ?? {},
    providerLayerPackage.dependencies ?? {},
  );

  await rm(releaseRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  await rm(packDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  await mkdir(join(releaseRoot, "dist"), { recursive: true });
  await mkdir(join(releaseRoot, "scripts"), { recursive: true });
  await mkdir(packDir, { recursive: true });

  await build({
    entryPoints: [join(repoRoot, "apps", "cli", "src", "index.tsx")],
    outfile: join(releaseRoot, "dist", "index.js"),
    bundle: true,
    platform: "node",
    target: "node22",
    format: "esm",
    sourcemap: false,
    external: Object.keys(dependencies),
  });

  await writeFile(
    join(releaseRoot, "package.json"),
    `${JSON.stringify(buildReleasePackageJson(rootPackage, dependencies), null, 2)}\n`,
    "utf8",
  );
  await writeFile(join(releaseRoot, "scripts", "postinstall.mjs"), buildPostinstallScript(rootPackage.version), "utf8");
  await cp(join(repoRoot, "README.md"), join(releaseRoot, "README.md"));

  const tarballName = (await runCommand("npm", ["pack"], releaseRoot)).trim();
  await rename(join(releaseRoot, tarballName), join(packDir, tarballName));
  const tarballPath = join(packDir, tarballName);

  console.log(`north npm release ready.`);
  console.log(`Package folder: ${releaseRoot}`);
  console.log(`Tarball: ${tarballPath}`);

  return {
    releaseRoot,
    tarballPath,
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await createNpmRelease();
}

function mergeDependencyMaps(...maps) {
  const merged = {};
  for (const dependencyMap of maps) {
    for (const [name, version] of Object.entries(dependencyMap)) {
      if (internalPackages.has(name)) {
        continue;
      }

      const existing = merged[name];
      if (existing && existing !== version) {
        throw new Error(`Dependency version conflict for ${name}: ${existing} vs ${version}`);
      }
      merged[name] = version;
    }
  }

  return merged;
}

function buildReleasePackageJson(rootPackage, dependencies) {
  return {
    name: "north",
    version: rootPackage.version,
    description: "North CLI shell with the Atlas coding agent",
    type: "module",
    bin: {
      north: "./dist/index.js",
      agentctl: "./dist/index.js",
    },
    files: ["dist", "scripts", "README.md"],
    scripts: {
      postinstall: "node ./scripts/postinstall.mjs",
    },
    engines: {
      node: rootPackage.engines?.node ?? ">=22.0.0",
    },
    dependencies,
  };
}

function buildPostinstallScript(version) {
  return [
    'import { mkdir, writeFile } from "node:fs/promises";',
    'import { homedir } from "node:os";',
    'import { dirname, join } from "node:path";',
    'import { fileURLToPath } from "node:url";',
    "",
    'const APP_NAME = "north";',
    'const CLI_NAME = "north";',
    'const PACKAGE_NAME = "north";',
    `const PACKAGE_VERSION = ${JSON.stringify(version)};`,
    'const packageRoot = join(dirname(fileURLToPath(import.meta.url)), "..");',
    'const packageSpecifier = resolvePackageSpecifier();',
    "",
    "const rootDir = resolveRootDir();",
    'const stateDir = join(rootDir, "state");',
    'const installFile = join(stateDir, "install.json");',
    'await mkdir(stateDir, { recursive: true });',
    'await writeFile(',
    "  installFile,",
    "  `${JSON.stringify({",
    '    channel: "npm",',
    "    installedAt: new Date().toISOString(),",
    "    binaryName: CLI_NAME,",
    "    packageName: PACKAGE_NAME,",
    "    packageVersion: PACKAGE_VERSION,",
    "    packageSpecifier,",
    "    sourcePath: packageRoot,",
    "    updateCommand: `${CLI_NAME} update --apply`,",
    "  }, null, 2)}\\n`,",
    '  "utf8",',
    ");",
    "",
    "function resolveRootDir() {",
    "  if (process.env.NORTH_HOME) {",
    "    return process.env.NORTH_HOME;",
    "  }",
    "",
    "  if (process.env.AGENTCTL_HOME) {",
    "    return process.env.AGENTCTL_HOME;",
    "  }",
    "",
    '  if (process.platform === "win32") {',
    '    return join(process.env.APPDATA ?? join(homedir(), "AppData", "Roaming"), APP_NAME);',
    "  }",
    "",
    '  if (process.platform === "darwin") {',
    '    return join(homedir(), "Library", "Application Support", APP_NAME);',
    "  }",
    "",
    '  return join(process.env.XDG_CONFIG_HOME ?? join(homedir(), ".config"), APP_NAME);',
    "}",
    "",
    "function resolvePackageSpecifier() {",
    '  const from = process.env.npm_package_from ?? process.env.npm_package_resolved ?? "";',
    "  if (!from || from === PACKAGE_NAME || from === `${PACKAGE_NAME}@${PACKAGE_VERSION}`) {",
    "    return `${PACKAGE_NAME}@latest`;",
    "  }",
    "",
    '  if (from.startsWith("file:")) {',
    '    return from.slice("file:".length);',
    "  }",
    "",
    "  return from;",
    "}",
    "",
  ].join("\n");
}

async function runCommand(command, args, commandCwd) {
  const useWindowsShell = process.platform === "win32";
  const executable = useWindowsShell ? process.env.ComSpec ?? "cmd.exe" : resolveExecutable(command);
  const childArgs = useWindowsShell
    ? ["/d", "/s", "/c", [command, ...args].map(quoteWindowsArg).join(" ")]
    : args;
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(executable, childArgs, {
      cwd: commandCwd,
      stdio: ["ignore", "pipe", "inherit"],
      windowsHide: true,
    });

    let stdout = "";
    child.stdout.on("data", (chunk) => {
      const text = String(chunk);
      stdout += text;
      process.stdout.write(text);
    });

    child.on("error", rejectPromise);
    child.on("exit", (code) => {
      if (code === 0) {
        resolvePromise(stdout.trim());
        return;
      }

      rejectPromise(new Error(`${command} ${args.join(" ")} failed with exit code ${code ?? "unknown"}`));
    });
  });
}

function resolveExecutable(command) {
  if (process.platform === "win32") {
    return `${command}.cmd`;
  }

  return command;
}

function quoteWindowsArg(value) {
  if (!value.length) {
    return '""';
  }

  if (!/[\s"]/u.test(value)) {
    return value;
  }

  return `"${value.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/g, "$1$1")}"`;
}
