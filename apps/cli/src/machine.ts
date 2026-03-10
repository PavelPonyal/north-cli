import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { arch, cpus, hostname, platform, totalmem } from "node:os";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export async function getMachineFingerprintHash(): Promise<string> {
  const parts = [
    process.platform,
    platform(),
    arch(),
    hostname(),
    cpus()[0]?.model ?? "",
    String(totalmem()),
    await readStableMachineId(),
  ].filter(Boolean);

  return createHash("sha256").update(parts.join("|")).digest("hex");
}

async function readStableMachineId(): Promise<string> {
  if (process.platform === "win32") {
    return readWindowsMachineGuid();
  }

  if (process.platform === "darwin") {
    return readMacPlatformUuid();
  }

  return readLinuxMachineId();
}

async function readWindowsMachineGuid(): Promise<string> {
  try {
    const { stdout } = await execFileAsync("reg", [
      "query",
      "HKLM\\SOFTWARE\\Microsoft\\Cryptography",
      "/v",
      "MachineGuid",
    ]);
    const match = stdout.match(/MachineGuid\s+REG_\w+\s+([^\r\n]+)/u);
    return match?.[1]?.trim() ?? "windows-machine-guid-unavailable";
  } catch {
    return "windows-machine-guid-unavailable";
  }
}

async function readMacPlatformUuid(): Promise<string> {
  try {
    const { stdout } = await execFileAsync("ioreg", ["-rd1", "-c", "IOPlatformExpertDevice"]);
    const match = stdout.match(/"IOPlatformUUID"\s*=\s*"([^"]+)"/u);
    return match?.[1]?.trim() ?? "mac-platform-uuid-unavailable";
  } catch {
    return "mac-platform-uuid-unavailable";
  }
}

async function readLinuxMachineId(): Promise<string> {
  for (const candidate of ["/etc/machine-id", "/var/lib/dbus/machine-id"]) {
    try {
      return (await readFile(candidate, "utf8")).trim();
    } catch {
      continue;
    }
  }

  return "linux-machine-id-unavailable";
}
