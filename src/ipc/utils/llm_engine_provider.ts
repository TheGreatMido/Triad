import { OpenAICompatibleChatLanguageModel } from "@ai-sdk/openai-compatible";
import { OpenAIResponsesLanguageModel } from "@ai-sdk/openai/internal";
import { createAnthropic } from "@ai-sdk/anthropic";
import {
  FetchFunction,
  loadApiKey,
  withoutTrailingSlash,
} from "@ai-sdk/provider-utils";

import log from "electron-log";
import { TriadError, TriadErrorKind } from "@/errors/triad_error";
import { getExtraProviderOptionsForEngine } from "./thinking_utils";
import { getTestFetchOption } from "./test_fetch_override";
import { TRIAD_INTERNAL_REQUEST_ID_HEADER } from "./provider_options";
import {
  describeRequestUrl,
  fetchWithRequestLogging,
} from "./model_request_logging";
import type { ModelSelection, UserSettings } from "../../lib/schemas";
import type { LanguageModel } from "ai";
import {
  findInvalidProviderApiKeyCharacter,
  formatInvalidProviderApiKeyMessage,
  normalizeProviderApiKeyInput,
} from "@/lib/providerApiKey";

import { withAnthropicPreservedThinking } from "./anthropic_preserved_thinking";

const logger = log.scope("llm_engine_provider");

export type ExampleChatModelId = string & {};
export interface ChatParams {
  providerId: string;
}

type TriadEngineProviderOptions = Record<string, any>;

export interface ExampleProviderSettings {
  /**
Example API key.
*/
  apiKey?: string;
  /**
Base URL for the API calls.
*/
  baseURL?: string;
  /**
Custom headers to include in the requests.
*/
  headers?: Record<string, string>;
  /**
Optional custom url query parameters to include in request urls.
*/
  queryParams?: Record<string, string>;
  /**
Custom fetch implementation. You can use it as a middleware to intercept requests,
or to provide a custom fetch implementation for e.g. testing.
*/
  fetch?: FetchFunction;

  triadOptions: {
    enableLazyEdits?: boolean;
    enableSmartFilesContext?: boolean;
    enableWebSearch?: boolean;
  };
  settings: UserSettings;
  modelSelection?: ModelSelection;
}

export interface TriadEngineProvider {
  /**
Creates a model for text generation.
*/
  (modelId: ExampleChatModelId, chatParams: ChatParams): LanguageModel;

  /**
Creates a chat model for text generation.
*/
  chatModel(modelId: ExampleChatModelId, chatParams: ChatParams): LanguageModel;

  freeChatModel(
    modelId: ExampleChatModelId,
    chatParams: ChatParams,
  ): LanguageModel;

  responses(modelId: ExampleChatModelId, chatParams: ChatParams): LanguageModel;

  anthropic(modelId: ExampleChatModelId, chatParams: ChatParams): LanguageModel;
}

// The Engine's free route only accepts text and image parts, so callers need
// to know when a model uses it before sending files.
const engineFreeModels = new WeakSet<object>();

export function isTriadEngineFreeModel(model: LanguageModel) {
  return typeof model === "object" && engineFreeModels.has(model);
}

export function createTriadEngine(
  options: ExampleProviderSettings,
): TriadEngineProvider {
  const modelSelection =
    options.modelSelection ??
    ({
      ...options.settings.selectedModel,
      effortLevel: "medium",
    } satisfies ModelSelection);
  const baseURL = withoutTrailingSlash(options.baseURL);
  logger.debug("creating triad engine with baseURL", baseURL);

  // Track request ID attempts
  const requestIdAttempts = new Map<string, number>();

  const getHeaders = () => ({
    Authorization: `Bearer ${getTriadEngineApiKey(options.apiKey)}`,
    ...options.headers,
  });

  interface CommonModelConfig {
    provider: string;
    url: ({ path }: { path: string }) => string;
    headers: () => Record<string, string>;
    fetch?: FetchFunction;
  }

  const getCommonModelConfig = (pathPrefix = ""): CommonModelConfig => ({
    provider: `triad-engine`,
    url: ({ path }) => {
      const url = new URL(`${baseURL}${pathPrefix}${path}`);
      if (options.queryParams) {
        url.search = new URLSearchParams(options.queryParams).toString();
      }
      return url.toString();
    },
    headers: getHeaders,
    fetch: options.fetch,
  });

  const appendQueryParams = (input: RequestInfo | URL): RequestInfo | URL => {
    if (!options.queryParams) {
      return input;
    }

    const appendToUrl = (urlValue: string) => {
      const url = new URL(urlValue);
      for (const [key, value] of Object.entries(options.queryParams ?? {})) {
        url.searchParams.set(key, value);
      }
      return url.toString();
    };

    if (typeof input === "string") {
      return appendToUrl(input);
    }
    if (input instanceof URL) {
      return new URL(appendToUrl(input.toString()));
    }
    if (input instanceof Request) {
      return new Request(appendToUrl(input.url), input);
    }
    return input;
  };

  // Custom fetch implementation that adds triad-specific options to the request
  const createTriadFetch = ({
    providerId,
    triadProviderOptions,
    disableTriadOptions = false,
    includeFreeQuotaKey = false,
  }: {
    providerId: string;
    triadProviderOptions?: TriadEngineProviderOptions;
    disableTriadOptions?: boolean;
    includeFreeQuotaKey?: boolean;
  }): FetchFunction => {
    return (input: RequestInfo | URL, init?: RequestInit) => {
      const requestInput = appendQueryParams(input);

      // Use default fetch if no init or body
      if (!init || !init.body || typeof init.body !== "string") {
        return (options.fetch || fetch)(requestInput, init);
      }

      try {
        // Parse the request body to manipulate it
        const parsedBody = {
          ...JSON.parse(init.body),
          ...getExtraProviderOptionsForEngine(providerId, modelSelection),
        };

        const getTriadOption = (key: string) =>
          key in parsedBody ? parsedBody[key] : triadProviderOptions?.[key];

        const triadVersionedFiles = getTriadOption("triadVersionedFiles");
        if ("triadVersionedFiles" in parsedBody) {
          delete parsedBody.triadVersionedFiles;
        }
        const triadFiles = getTriadOption("triadFiles");
        if ("triadFiles" in parsedBody) {
          delete parsedBody.triadFiles;
        }
        // Read from body (OpenAICompatible models spread providerOptions into
        // the body) with a fallback to an internal header (OpenAIResponses
        // models don't forward providerOptions, so we pass it via header).
        const requestId =
          getTriadOption("triadRequestId") ??
          (init.headers as Record<string, string> | undefined)?.[
            TRIAD_INTERNAL_REQUEST_ID_HEADER
          ];
        if ("triadRequestId" in parsedBody) {
          delete parsedBody.triadRequestId;
        }
        const triadAppId = getTriadOption("triadAppId");
        if ("triadAppId" in parsedBody) {
          delete parsedBody.triadAppId;
        }
        const triadDisableFiles =
          disableTriadOptions || getTriadOption("triadDisableFiles");
        if ("triadDisableFiles" in parsedBody) {
          delete parsedBody.triadDisableFiles;
        }
        const triadMentionedApps = getTriadOption("triadMentionedApps");
        if ("triadMentionedApps" in parsedBody) {
          delete parsedBody.triadMentionedApps;
        }
        const triadSmartContextMode = getTriadOption("triadSmartContextMode");
        if ("triadSmartContextMode" in parsedBody) {
          delete parsedBody.triadSmartContextMode;
        }

        // Track and modify requestId with attempt number
        let modifiedRequestId = requestId;
        if (requestId) {
          const currentAttempt = (requestIdAttempts.get(requestId) || 0) + 1;
          requestIdAttempts.set(requestId, currentAttempt);
          modifiedRequestId = `${requestId}:attempt-${currentAttempt}`;
        }

        // Add files to the request if they exist
        if (!triadDisableFiles) {
          parsedBody.triad_options = {
            files: triadFiles,
            versioned_files: triadVersionedFiles,
            enable_lazy_edits: options.triadOptions.enableLazyEdits,
            enable_smart_files_context:
              options.triadOptions.enableSmartFilesContext,
            smart_context_mode: triadSmartContextMode,
            enable_web_search: options.triadOptions.enableWebSearch,
            app_id: triadAppId,
          };
          if (triadMentionedApps?.length) {
            parsedBody.triad_options.mentioned_apps = triadMentionedApps;
          }
        }

        // Return modified request with files included and requestId in headers
        const { [TRIAD_INTERNAL_REQUEST_ID_HEADER]: _, ...outgoingHeaders } =
          (init.headers as Record<string, string>) ?? {};
        const modifiedInit = {
          ...init,
          headers: {
            ...outgoingHeaders,
            ...(modifiedRequestId && {
              "X-Triad-Request-Id": modifiedRequestId,
            }),
            ...(includeFreeQuotaKey &&
              requestId && {
                "X-Triad-Free-Quota-Key": requestId,
              }),
          },
          body: JSON.stringify(parsedBody),
        };

        // Use the provided fetch or default fetch
        const fetchFn =
          providerId === "anthropic"
            ? withAnthropicPreservedThinking(options.fetch)
            : options.fetch || fetch;
        return fetchWithRequestLogging(
          modifiedRequestId ?? "engine",
          describeRequestUrl(requestInput),
          () => fetchFn(requestInput, modifiedInit),
        );
      } catch (e) {
        logger.error("Error parsing request body", e);
        // If parsing fails, use original request
        return (options.fetch || fetch)(requestInput, init);
      }
    };
  };

  const createChatModel = (
    modelId: ExampleChatModelId,
    chatParams: ChatParams,
    pathPrefix = "",
  ) => {
    const config = {
      ...getCommonModelConfig(pathPrefix),
      fetch: createTriadFetch({
        providerId: chatParams.providerId,
        disableTriadOptions: pathPrefix === "/free",
        includeFreeQuotaKey: pathPrefix === "/free",
      }),
    };

    return new OpenAICompatibleChatLanguageModel(modelId, config);
  };

  const createFreeChatModel = (
    modelId: ExampleChatModelId,
    chatParams: ChatParams,
  ) => {
    const model = createChatModel(modelId, chatParams, "/free");
    engineFreeModels.add(model);
    return model;
  };

  const createResponsesModel = (
    modelId: ExampleChatModelId,
    chatParams: ChatParams,
  ) => {
    const config = {
      ...getCommonModelConfig(),
      fetch: createTriadFetch({ providerId: chatParams.providerId }),
    };

    return new OpenAIResponsesLanguageModel(modelId, config);
  };

  const createAnthropicModel = (
    modelId: ExampleChatModelId,
    chatParams: ChatParams,
  ) => {
    const createModel = (triadProviderOptions?: TriadEngineProviderOptions) => {
      const provider = createAnthropic({
        authToken: getTriadEngineApiKey(options.apiKey),
        baseURL,
        headers: options.headers,
        fetch: createTriadFetch({
          providerId: chatParams.providerId,
          triadProviderOptions,
        }),
        name: "triad-engine",
      });

      return provider(modelId);
    };
    const model = createModel();
    const getTriadProviderOptions = (callOptions: {
      providerOptions?: Record<string, unknown>;
    }) =>
      callOptions.providerOptions?.["triad-engine"] as
        | TriadEngineProviderOptions
        | undefined;

    const wrappedModel = {
      specificationVersion: model.specificationVersion,
      provider: model.provider,
      modelId: model.modelId,
      supportedUrls: model.supportedUrls,
      doGenerate: (callOptions) =>
        createModel(getTriadProviderOptions(callOptions)).doGenerate(
          callOptions,
        ),
      doStream: (callOptions) =>
        createModel(getTriadProviderOptions(callOptions)).doStream(callOptions),
    } satisfies LanguageModel;

    const defaultObjectGenerationMode = (
      model as LanguageModel & { defaultObjectGenerationMode?: unknown }
    ).defaultObjectGenerationMode;
    if (defaultObjectGenerationMode !== undefined) {
      Object.assign(wrappedModel, { defaultObjectGenerationMode });
    }

    return wrappedModel;
  };

  const provider = (modelId: ExampleChatModelId, chatParams: ChatParams) =>
    createChatModel(modelId, chatParams);

  provider.chatModel = createChatModel;
  provider.freeChatModel = createFreeChatModel;
  provider.responses = createResponsesModel;
  provider.anthropic = createAnthropicModel;

  return provider;
}

export async function transcribeWithTriadEngine(
  audioBuffer: Buffer,
  filename: string,
  requestId: string,
  options: ExampleProviderSettings,
): Promise<string> {
  const baseURL = withoutTrailingSlash(options.baseURL);
  const apiKey = getTriadEngineApiKey(options.apiKey);
  logger.info("transcribing with triad engine with baseURL", baseURL);

  const formData = new FormData();
  const mimeType = filename.endsWith(".webm")
    ? "audio/webm"
    : filename.endsWith(".mp3")
      ? "audio/mpeg"
      : filename.endsWith(".wav")
        ? "audio/wav"
        : filename.endsWith(".m4a")
          ? "audio/mp4"
          : "audio/webm";
  const audioBytes = new Uint8Array(
    audioBuffer.buffer as ArrayBuffer,
    audioBuffer.byteOffset,
    audioBuffer.byteLength,
  );
  const blob = new Blob([audioBytes], { type: mimeType });
  formData.append("file", blob, filename);
  formData.append("model", "triad/transcribe");

  const fetchFn = options.fetch || getTestFetchOption().fetch || fetch;
  const response = await fetchFn(`${baseURL}/audio/transcriptions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "X-Triad-Request-Id": requestId,
      ...options.headers,
    },
    body: formData,
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new TriadError(
      `Triad Engine transcription failed: ${response.status} ${response.statusText} - ${errorText}`,
      TriadErrorKind.External,
    );
  }
  const data = (await response.json()) as { text: string };
  return data.text;
}

function getTriadEngineApiKey(apiKey: string | undefined): string {
  const loadedApiKey = loadApiKey({
    apiKey,
    environmentVariableName: "TRIAD_PRO_API_KEY",
    description: "Triad Pro API key",
  });
  const normalizedApiKey = normalizeProviderApiKeyInput(loadedApiKey);
  const invalidCharacter = findInvalidProviderApiKeyCharacter(normalizedApiKey);
  if (invalidCharacter) {
    throw new TriadError(
      formatInvalidProviderApiKeyMessage("Triad", invalidCharacter),
      TriadErrorKind.Validation,
    );
  }
  return normalizedApiKey;
}
