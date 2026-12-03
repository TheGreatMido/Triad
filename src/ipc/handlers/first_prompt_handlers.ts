import { ipcMain } from "electron";
import log from "electron-log";
import { firstPromptSendContracts } from "../types/first_prompt";
import { assertTrustedRenderer } from "../utils/renderer_security";
import { registerTrustedSendHandler } from "./trusted_handle";
import {
  firstPromptCreationRegistry,
  logFirstPromptCreationCleanupFailure,
} from "../services/first_prompt_creation_service";

const logger = log.scope("first_prompt_handlers");

export function registerFirstPromptHandlers(): void {
  const commitHandler = (_event: unknown, input: unknown) => {
    try {
      const parsed = firstPromptSendContracts.commitCreation.input.parse(input);
      firstPromptCreationRegistry.commit(parsed.operationId);
    } catch (error) {
      logger.error("Ignoring invalid first-prompt commit", error);
    }
  };

  registerTrustedSendHandler(
    firstPromptSendContracts.commitCreation.channel,
    commitHandler,
  );

  ipcMain?.on(
    firstPromptSendContracts.commitCreation.channel,
    (event, input: unknown) => {
      try {
        assertTrustedRenderer(event);
        commitHandler(event, input);
      } catch (error) {
        logger.error("Ignoring invalid first-prompt commit", error);
      }
    },
  );

  const cancelHandler = (_event: unknown, input: unknown) => {
    try {
      const parsed = firstPromptSendContracts.cancelCreation.input.parse(input);
      void firstPromptCreationRegistry
        .cancel(parsed.operationId)
        .catch((error) =>
          logFirstPromptCreationCleanupFailure(parsed.operationId, error),
        );
    } catch (error) {
      logger.error("Ignoring invalid first-prompt cancellation", error);
    }
  };

  registerTrustedSendHandler(
    firstPromptSendContracts.cancelCreation.channel,
    cancelHandler,
  );

  ipcMain?.on(
    firstPromptSendContracts.cancelCreation.channel,
    (event, input: unknown) => {
      try {
        assertTrustedRenderer(event);
        cancelHandler(event, input);
      } catch (error) {
        logger.error("Ignoring invalid first-prompt cancellation", error);
      }
    },
  );
}
