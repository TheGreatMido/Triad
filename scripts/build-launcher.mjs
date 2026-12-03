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

const iconFile = path.join(repoRoot, "assets", "icon", "logo.ico");

const targets = [
  {
    name: "Triad Desktop Launcher",
    sourceFile: path.join(repoRoot, "scripts", "launcher", "TriadLauncher.cs"),
    outputFile: path.join(repoRoot, "Triad.exe"),
  },
  {
    name: "Triad Web Server Launcher",
    sourceFile: path.join(
      repoRoot,
      "scripts",
      "launcher",
      "TriadWebServerLauncher.cs",
    ),
    outputFile: path.join(repoRoot, "Triad Web Server.exe"),
  },
];

for (const target of targets) {
  const args = [
    "/nologo",
    "/optimize+",
    "/target:exe",
    `/out:${target.outputFile}`,
  ];

  if (fs.existsSync(iconFile)) {
    args.push(`/win32icon:${iconFile}`);
  }

  args.push(target.sourceFile);

  console.log(`Compiling ${target.outputFile} using ${cscPath}...`);
  const result = spawnSync(cscPath, args, {
    cwd: repoRoot,
    stdio: "inherit",
  });

  if (result.status !== 0) {
    console.error(`Compilation of ${target.outputFile} failed.`);
    process.exit(result.status ?? 1);
  }

  console.log(`Successfully built ${target.outputFile}!`);
}
