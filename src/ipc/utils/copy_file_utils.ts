import fs from "node:fs";
import path from "node:path";
import log from "electron-log";
import { assertMutationPathAllowed, safeJoin } from "./path_utils";
import { gitAdd } from "./git_utils";
import {
  TRIAD_MEDIA_DIR_NAME,
  isWithinTriadMediaDir,
  resolveAttachmentLogicalPath,
} from "./media_path_utils";
import {
  appOperationCoordinator,
  readAppResource,
} from "../services/app_operation_coordinator";
import { deploySupabaseFunction } from "../../supabase_admin/supabase_management_client";
import {
  isServerFunction,
  isSharedServerModule,
  extractFunctionNameFromPath,
} from "../../supabase_admin/supabase_utils";
import { TriadError, TriadErrorKind } from "@/errors/triad_error";
import { db } from "@/db";
import { apps } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getTriadAppPath } from "@/paths/paths";

const logger = log.scope("copy_file_utils");

export interface CopyFileResult {
  /** Whether the destination is a shared server module */
  sharedModuleChanged: boolean;
  /** Function deploy skipped because a shared server module changed first */
  skippedFunctionDeploy?: string;
  /** Error from Supabase function deployment, if any */
  deployError?: unknown;
}

/**
 * Copy a file within a Triad app, with security validation, git staging,
 * and optional Supabase function deployment.
 *
 * @throws Error if an absolute source path is outside the app's .triad/media directory.
 *   Relative paths are resolved within the app root (consistent with write_file access).
 * @throws Error if the source file does not exist
 */
export async function executeCopyFile({
  from,
  to,
  appId,
  isSharedModulesChanged,
  allowDeploySideEffects,
  signal,
}: {
  from: string;
  to: string;
  appId: number;
  isSharedModulesChanged?: boolean;
  allowDeploySideEffects?: boolean;
  signal?: AbortSignal;
}): Promise<CopyFileResult> {
  const normalizedSource = from.replaceAll("\\", "/");
  const readsMedia =
    from.startsWith("attachments:") ||
    path.isAbsolute(from) ||
    normalizedSource === TRIAD_MEDIA_DIR_NAME ||
    normalizedSource.startsWith(`${TRIAD_MEDIA_DIR_NAME}/`);
  const result = await appOperationCoordinator.run(
    {
      appId,
      operation: "copy-app-file",
      resources: [
        readAppResource("app-path"),
        readAppResource("provider"),
        ...(readsMedia ? [readAppResource("media")] : []),
        "repository",
      ],
      // No signal here: Build mode applies the rest of a response's file
      // mutations after Stop, so cancelling only the copy would leave the
      // response half-applied. Cancellation applies to the deploy below.
    },
    async () => {
      const app = await db.query.apps.findFirst({
        where: eq(apps.id, appId),
      });
      if (!app) {
        throw new TriadError("App not found", TriadErrorKind.NotFound);
      }
      const appPath = getTriadAppPath(app.path);
      const { supabaseProjectId, supabaseOrganizationSlug } = app;

      // Resolve the source path: allow both .triad/media paths and app-relative paths
      let fromFullPath: string;
      if (from.startsWith("attachments:")) {
        const attachment = await resolveAttachmentLogicalPath(appPath, from);
        if (!attachment) {
          throw new TriadError(
            `Attachment does not exist: ${from}`,
            TriadErrorKind.NotFound,
          );
        }
        fromFullPath = attachment.filePath;
      } else if (path.isAbsolute(from)) {
        // Security: only allow absolute paths within the app's .triad/media directory
        if (!isWithinTriadMediaDir(from, appPath)) {
          throw new Error(
            `Absolute source paths are only allowed within the .triad/media directory`,
          );
        }
        fromFullPath = path.resolve(from);
      } else {
        fromFullPath = safeJoin(appPath, from);
      }

      const operationPath = await assertMutationPathAllowed({
        appPath,
        relativePath: to,
      });
      const toFullPath = safeJoin(appPath, operationPath);

      if (!fs.existsSync(fromFullPath)) {
        throw new TriadError(
          `Source file does not exist: ${from}`,
          TriadErrorKind.NotFound,
        );
      }

      // Security: resolve symlinks and re-validate that paths remain within bounds.
      // path.resolve() does not follow symlinks, so an attacker could place a
      // symlink inside the allowed directory that points outside it.
      const realFromPath = fs.realpathSync(fromFullPath);
      const resolvedAppPath = fs.realpathSync(appPath);
      if (
        path.isAbsolute(from) &&
        !isWithinTriadMediaDir(realFromPath, resolvedAppPath)
      ) {
        throw new Error(
          `Source path resolves to a location outside the .triad/media directory (possible symlink traversal)`,
        );
      }
      if (
        !path.isAbsolute(from) &&
        !realFromPath.startsWith(resolvedAppPath + path.sep) &&
        realFromPath !== resolvedAppPath
      ) {
        throw new Error(
          `Source path resolves to a location outside the app directory (possible symlink traversal)`,
        );
      }

      // Track if this involves shared modules
      const sharedModuleChanged = isSharedServerModule(operationPath);

      // Ensure destination directory exists
      const dirPath = path.dirname(toFullPath);
      fs.mkdirSync(dirPath, { recursive: true });

      // Copy the file (do not follow symlinks at destination)
      fs.copyFileSync(fromFullPath, toFullPath);
      logger.log(`Successfully copied file: ${fromFullPath} -> ${toFullPath}`);

      // Add to git
      await gitAdd({ path: appPath, filepath: operationPath });

      // Deploy Supabase function if applicable
      const effectiveSharedModulesChanged =
        isSharedModulesChanged || sharedModuleChanged;
      let deployRequest:
        | Parameters<typeof deploySupabaseFunction>[0]
        | undefined;
      let skippedFunctionDeploy: string | undefined;
      if (supabaseProjectId && isServerFunction(operationPath)) {
        const functionName = extractFunctionNameFromPath(operationPath);
        if (
          !effectiveSharedModulesChanged &&
          allowDeploySideEffects !== false
        ) {
          deployRequest = {
            appId,
            supabaseProjectId,
            functionName,
            appPath,
            organizationSlug: supabaseOrganizationSlug ?? null,
            signal,
          };
        } else {
          skippedFunctionDeploy = functionName;
        }
      }

      return {
        sharedModuleChanged,
        skippedFunctionDeploy,
        deployRequest,
      };
    },
  );
  const { deployRequest, ...publicResult } = result;
  if (!deployRequest) return publicResult;
  try {
    await deploySupabaseFunction(deployRequest);
    return publicResult;
  } catch (deployError) {
    logger.error("Failed to deploy Supabase function after copy:", deployError);
    return { ...publicResult, deployError };
  }
}
