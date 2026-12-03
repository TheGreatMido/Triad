using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;

[assembly: AssemblyTitle("Triad Web Server")]
[assembly: AssemblyProduct("Triad Web Server")]
[assembly: AssemblyDescription("Triad AI App Builder Web Server Launcher")]
[assembly: AssemblyVersion("1.20.0.0")]
[assembly: AssemblyFileVersion("1.20.0.0")]

namespace TriadWebServerLauncher
{
    static class Program
    {
        [DllImport("kernel32.dll", SetLastError = true)]
        static extern IntPtr GetConsoleWindow();

        [DllImport("user32.dll", SetLastError = true)]
        static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

        const int SW_HIDE = 0;
        const int SW_SHOW = 5;

        [DllImport("kernel32.dll", SetLastError = true)]
        static extern uint GetConsoleProcessList(uint[] processList, uint processCount);

        static bool IsLaunchedFromExplorer()
        {
            try
            {
                uint[] processList = new uint[2];
                uint count = GetConsoleProcessList(processList, 2);
                return count <= 1;
            }
            catch
            {
                return false;
            }
        }

        static void Main(string[] args)
        {
            bool launchedFromExplorer = IsLaunchedFromExplorer();
            bool hideConsole = false;
            List<string> forwardedArgs = new List<string>();

            foreach (string arg in args)
            {
                if (string.Equals(arg, "--no-console", StringComparison.OrdinalIgnoreCase) ||
                    string.Equals(arg, "--silent", StringComparison.OrdinalIgnoreCase) ||
                    string.Equals(arg, "--hidden", StringComparison.OrdinalIgnoreCase))
                {
                    hideConsole = true;
                }
                else
                {
                    forwardedArgs.Add(arg);
                }
            }

            if (hideConsole)
            {
                IntPtr hWnd = GetConsoleWindow();
                if (hWnd != IntPtr.Zero)
                {
                    ShowWindow(hWnd, SW_HIDE);
                }
            }

            try
            {
                Console.Title = "Triad Web Server";
            }
            catch
            {
                // Ignore if console title cannot be set
            }

            string projectRoot = AppDomain.CurrentDomain.BaseDirectory;
            if (projectRoot.EndsWith(Path.DirectorySeparatorChar.ToString()) ||
                projectRoot.EndsWith(Path.AltDirectorySeparatorChar.ToString()))
            {
                projectRoot = projectRoot.Substring(0, projectRoot.Length - 1);
            }

            string packageJsonPath = Path.Combine(projectRoot, "package.json");
            if (!File.Exists(packageJsonPath))
            {
                ShowError("Error: Could not find package.json in " + projectRoot + ".\nPlease ensure Triad Web Server.exe is placed in the project root directory.", launchedFromExplorer);
                Environment.Exit(1);
                return;
            }

            string nodeExe = FindNodeExecutable(projectRoot);
            if (string.IsNullOrEmpty(nodeExe))
            {
                ShowError("Error: Node.js was not found on your system.\nPlease install Node.js (https://nodejs.org) or add node.exe to your PATH.", launchedFromExplorer);
                Environment.Exit(1);
                return;
            }

            string nodeDir = Path.GetDirectoryName(nodeExe);
            EnsurePathContains(nodeDir);

            string nodeModulesBin = Path.Combine(projectRoot, "node_modules", ".bin");
            if (Directory.Exists(nodeModulesBin))
            {
                EnsurePathContains(nodeModulesBin);
            }

            string supervisorScript = Path.Combine(projectRoot, "scripts", "start-supervisor.mjs");
            if (!File.Exists(supervisorScript))
            {
                ShowError("Error: Could not find start supervisor script at " + supervisorScript, launchedFromExplorer);
                Environment.Exit(1);
                return;
            }

            if (!hideConsole)
            {
                Console.ForegroundColor = ConsoleColor.Cyan;
                Console.WriteLine("============================================================");
                Console.WriteLine("             Starting Triad Web Server...                   ");
                Console.WriteLine("============================================================");
                Console.ResetColor();
                Console.WriteLine("Project Root: " + projectRoot);
                Console.WriteLine("Node Binary:  " + nodeExe);
                Console.WriteLine();
                Console.ForegroundColor = ConsoleColor.Green;
                Console.WriteLine("Launching Triad in Web Server mode (headless)...");
                Console.WriteLine("Web interface will be available at: http://localhost:44444");
                Console.ResetColor();
                Console.ForegroundColor = ConsoleColor.Yellow;
                Console.WriteLine("(Cold start compiles frontend modules; this may take ~30-60s on first load)");
                Console.ResetColor();
                Console.WriteLine();
            }

            StringBuilder argumentBuilder = new StringBuilder();
            argumentBuilder.Append(QuoteArgument(supervisorScript));
            argumentBuilder.Append(" --web-server-only");

            foreach (string arg in forwardedArgs)
            {
                argumentBuilder.Append(" ");
                argumentBuilder.Append(QuoteArgument(arg));
            }

            ProcessStartInfo psi = new ProcessStartInfo();
            psi.FileName = nodeExe;
            psi.Arguments = argumentBuilder.ToString();
            psi.WorkingDirectory = projectRoot;
            psi.UseShellExecute = false;
            psi.EnvironmentVariables["NODE_ENV"] = "development";
            psi.EnvironmentVariables["TRIAD_WEB_SERVER_ONLY"] = "true";

            Process childProcess = null;

            Console.CancelKeyPress += delegate(object sender, ConsoleCancelEventArgs e)
            {
                e.Cancel = true;
                if (childProcess != null && !childProcess.HasExited)
                {
                    try
                    {
                        childProcess.Kill();
                    }
                    catch
                    {
                    }
                }
            };

            try
            {
                childProcess = Process.Start(psi);
                if (childProcess != null)
                {
                    childProcess.WaitForExit();
                    Environment.Exit(childProcess.ExitCode);
                }
            }
            catch (Exception ex)
            {
                ShowError("Failed to start Triad Web Server:\n" + ex.Message, launchedFromExplorer);
                Environment.Exit(1);
            }
        }

        static string FindNodeExecutable(string projectRoot)
        {
            string pathEnv = Environment.GetEnvironmentVariable("PATH") ?? "";
            string[] paths = pathEnv.Split(Path.PathSeparator);

            foreach (string p in paths)
            {
                if (string.IsNullOrEmpty(p)) continue;
                try
                {
                    string candidate = Path.Combine(p.Trim(), "node.exe");
                    if (File.Exists(candidate))
                    {
                        return candidate;
                    }
                }
                catch
                {
                }
            }

            string[] commonLocations = new string[]
            {
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "nodejs", "node.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "nodejs", "node.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "node", "node.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "npm", "node.exe"),
                @"C:\Program Files\nodejs\node.exe",
                @"C:\Program Files (x86)\nodejs\node.exe"
            };

            foreach (string candidate in commonLocations)
            {
                try
                {
                    if (File.Exists(candidate))
                    {
                        return candidate;
                    }
                }
                catch
                {
                }
            }

            return null;
        }

        static void EnsurePathContains(string directory)
        {
            if (string.IsNullOrEmpty(directory) || !Directory.Exists(directory)) return;

            string currentPath = Environment.GetEnvironmentVariable("PATH") ?? "";
            string[] parts = currentPath.Split(Path.PathSeparator);
            foreach (string part in parts)
            {
                if (string.Equals(part.Trim(), directory.Trim(), StringComparison.OrdinalIgnoreCase))
                {
                    return;
                }
            }

            string newPath = directory + Path.PathSeparator + currentPath;
            Environment.SetEnvironmentVariable("PATH", newPath);
        }

        static string QuoteArgument(string argument)
        {
            if (string.IsNullOrEmpty(argument))
            {
                return "\"\"";
            }

            if (!argument.Contains(" ") && !argument.Contains("\t") && !argument.Contains("\""))
            {
                return argument;
            }

            StringBuilder sb = new StringBuilder();
            sb.Append('"');
            for (int i = 0; i < argument.Length; ++i)
            {
                char c = argument[i];
                if (c == '"')
                {
                    sb.Append("\\\"");
                }
                else if (c == '\\')
                {
                    int numBackslashes = 1;
                    while (i + 1 < argument.Length && argument[i + 1] == '\\')
                    {
                        numBackslashes++;
                        i++;
                    }
                    if (i + 1 == argument.Length)
                    {
                        sb.Append(new string('\\', numBackslashes * 2));
                    }
                    else if (argument[i + 1] == '"')
                    {
                        sb.Append(new string('\\', numBackslashes * 2 + 1));
                        sb.Append('"');
                        i++;
                    }
                    else
                    {
                        sb.Append(new string('\\', numBackslashes));
                    }
                }
                else
                {
                    sb.Append(c);
                }
            }
            sb.Append('"');
            return sb.ToString();
        }

        static void ShowError(string message, bool launchedFromExplorer)
        {
            try
            {
                Console.ForegroundColor = ConsoleColor.Red;
                Console.Error.WriteLine(message);
                Console.ResetColor();

                if (launchedFromExplorer)
                {
                    Console.WriteLine("\nPress any key to exit...");
                    Console.ReadKey(true);
                }
            }
            catch
            {
            }
        }
    }
}
