import { spawn } from "node:child_process";
import { basename, dirname } from "node:path";

import { createNpmRelease } from "./release-npm.mjs";

const { tarballPath } = await createNpmRelease();
await runCommand("npm", ["install", "-g", basename(tarballPath)], dirname(tarballPath));

console.log(`north was installed globally from ${tarballPath}`);

async function runCommand(command, args, commandCwd) {
  const useWindowsShell = process.platform === "win32";
  const executable = useWindowsShell ? process.env.ComSpec ?? "cmd.exe" : command;
  const childArgs = useWindowsShell
    ? ["/d", "/s", "/c", [command, ...args].map(quoteWindowsArg).join(" ")]
    : args;
  await new Promise((resolvePromise, rejectPromise) => {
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

function quoteWindowsArg(value) {
  if (!value.length) {
    return '""';
  }

  if (!/[\s"]/u.test(value)) {
    return value;
  }

  return `"${value.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/g, "$1$1")}"`;
}
