import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

const cscCandidates = [
  "C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe",
  "C:\\Windows\\Microsoft.NET\\Framework\\v4.0.30319\\csc.exe",
];

const cscPath = cscCandidates.find((p) => fs.existsSync(p));

if (!cscPath) {
  console.error("Error: Could not find csc.exe (.NET Framework C# compiler).");
  process.exit(1);
}

const sourceFile = path.join(
  repoRoot,
  "scripts",
  "launcher",
  "TriadLauncher.cs",
);
const iconFile = path.join(repoRoot, "assets", "icon", "logo.ico");
const outputFile = path.join(repoRoot, "Triad.exe");

const args = ["/nologo", "/optimize+", "/target:exe", `/out:${outputFile}`];

if (fs.existsSync(iconFile)) {
  args.push(`/win32icon:${iconFile}`);
}

args.push(sourceFile);

console.log(`Compiling ${outputFile} using ${cscPath}...`);
const result = spawnSync(cscPath, args, {
  cwd: repoRoot,
  stdio: "inherit",
});

if (result.status !== 0) {
  console.error("Compilation failed.");
  process.exit(result.status ?? 1);
}

console.log(`Successfully built ${outputFile}!`);
