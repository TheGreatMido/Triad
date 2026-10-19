import { withAnthropicPreservedThinking } from "./anthropic_preserved_thinking";
import type { ExternalModelAdmission } from "../services/external_model_admission";
import {
  AUTO_TRIAD_PRO_MODEL_ALIASES,
  AUTO_BALANCED_ALIAS,
  resolveAutoModelCandidate,
  type AutoModelCandidates,
  type ResolvedAliasModel,
} from "../services/auto_model_candidates";
import { wrapExternalModelBilling } from "./external_model_billing";
import { createOpenAI } from "@ai-sdk/openai";
import { createGoogleGenerativeAI as createGoogle } from "@ai-sdk/google";
import { createAnthropic } from "@ai-sdk/anthropic";
import { createXai } from "@ai-sdk/xai";
import { createVertex as createGoogleVertex } from "@ai-sdk/google-vertex";
import { createAzure } from "@ai-sdk/azure";
import type { LanguageModel } from "ai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { createAmazonBedrock } from "@ai-sdk/amazon-bedrock";
import type { FetchFunction } from "@ai-sdk/provider-utils";
import type {
  LargeLanguageModel,
  ModelSelection,
  UserSettings,
  VertexProviderSetting,
  AzureProviderSetting,
} from "../../lib/schemas";
import { getEnvVar } from "./read_env";
import { getMaxTokens, getTemperature } from "./token_utils";
import log from "electron-log";
import { FREE_OPENROUTER_MODEL_NAMES } from "../shared/language_model_constants";
import { getLanguageModelProviders } from "../shared/language_model_helpers";
import { resolveBuiltinModelAlias } from "../shared/remote_language_model_catalog";
import { LanguageModelProvider } from "@/ipc/types";
import {
  createTriadEngine,
  isTriadEngineFreeModel,
  type TriadEngineProvider,
} from "./llm_engine_provider";

import { getLmStudioBaseUrl } from "./lm_studio_utils";
import { createOllamaProvider } from "./ollama_provider";
import { getOllamaApiUrl } from "../handlers/local_model_ollama_handler";
import { createFallback } from "./fallback_ai_model";
import { getTriadEngineBaseUrl } from "./triad_engine_url";
import { getTestFetchOption } from "./test_fetch_override";
import { TriadError, TriadErrorKind } from "@/errors/triad_error";
import {
  findInvalidProviderApiKeyCharacter,
  formatInvalidProviderApiKeyMessage,
  normalizeProviderApiKeyInput,
} from "@/lib/providerApiKey";
import { FREE_PRO_MODEL_NAME, isFreeProModel } from "@/lib/freeProModel";
import { getOpenRouterAppAttributionHeaders } from "./openrouter_attribution";
import { resolveModelSelection } from "./model_effort";
import { getModelPreferenceKey } from "@/lib/modelEffort";
import { getAutoSidekickRuntimeModel } from "@/lib/autoSidekick";
import { usesOpenAIResponsesApi } from "./openai_responses_utils";
import { createCodexSubscriptionModel } from "./codex_subscription_provider";
import { ClaudeCodeModel } from "../services/claude_code/model";
import { resolveSubscriptionModel } from "../services/resolve_subscription_model";
import { subscriptionBillingKey } from "../services/subscription_billing";

// The test-only fetch seam lives in ./test_fetch_override (dependency-free,
// so secondary factories can use it without import cycles). Re-exported here
// for existing importers.
export { setModelClientFetchForTesting } from "./test_fetch_override";

function getModelClientFetchOption(): { fetch?: FetchFunction } {
  return getTestFetchOption();
}

const AUTO_MODEL_ALIASES = [
  ...AUTO_TRIAD_PRO_MODEL_ALIASES,
  "triad/auto/openrouter",
] as const;

const OPENROUTER_FREE_MODEL_NAME = "openrouter/free";
const AUTO_BALANCED_MODEL_NAME = "balanced";

export interface ModelClient {
  model: LanguageModel;
  builtinProviderId?: string;
  reasoningEffortProviderId?: string;
  /** Actual source, including the active candidate of an Auto fallback chain. */
  getRuntimeModel?: () => ModelSelection;
}

// Providers whose APIs reject or silently drop inline PDF file parts.
const PDF_UNSUPPORTED_PROVIDERS = new Set(["xai", "ollama", "lmstudio"]);

/**
 * Whether this client can send inline PDF file parts. Unknown providers are
 * assumed to support them; their API errors surface like any other.
 */
export function modelClientSupportsPdfInput(modelClient: ModelClient) {
  if (isTriadEngineFreeModel(modelClient.model)) {
    return false;
  }
  return !PDF_UNSUPPORTED_PROVIDERS.has(modelClient.builtinProviderId ?? "");
}

async function createResolvedAliasClient({
  provider,
  resolvedModel,
  modelId,
  selection,
  settings,
  context,
}: {
  provider: TriadEngineProvider;
  resolvedModel: ResolvedAliasModel;
  modelId: string;
  selection: ModelSelection;
  settings: UserSettings;
  context?: { chatId: number; externalModelAdmission?: ExternalModelAdmission };
}) {
  return {
    selection,
    model:
      selection.connection === "subscription"
        ? await createCodexSubscriptionModel(
            selection.name,
            subscriptionBillingKey(settings),
            context,
            settings.chatgptFastMode,
          )
        : createTriadEngineAliasModel({ provider, resolvedModel, modelId }),
  };
}

export interface ModelClientResult {
  modelClient: ModelClient;
  runtimeModel: LargeLanguageModel;
  isEngineEnabled?: boolean;
  isSmartContextEnabled?: boolean;
}

function createTriadEngineAliasModel({
  provider,
  resolvedModel,
  modelId,
}: {
  provider: TriadEngineProvider;
  resolvedModel: ResolvedAliasModel;
  modelId: string;
}): LanguageModel {
  if (resolvedModel.apiProtocol === "responses") {
    return provider.responses(modelId, {
      providerId: resolvedModel.providerId,
    });
  }
  if (resolvedModel.apiProtocol === "messages") {
    return provider.anthropic(modelId, {
      providerId: resolvedModel.providerId,
    });
  }
  if (resolvedModel.apiProtocol === "chat-completions") {
    return provider(modelId, { providerId: resolvedModel.providerId });
  }

  // Preserve the established transport for aliases that predate apiProtocol.
  if (resolvedModel.providerId === "openai") {
    return provider.responses(modelId, {
      providerId: resolvedModel.providerId,
    });
  }
  if (resolvedModel.providerId === "anthropic") {
    return provider.anthropic(modelId, {
      providerId: resolvedModel.providerId,
    });
  }
  return provider(modelId, { providerId: resolvedModel.providerId });
}

const logger = log.scope("getModelClient");
export async function getModelClient(
  selectedModel: LargeLanguageModel,
  settings: UserSettings,
  modelSelectionOverride?: ModelSelection,
  context?: {
    chatId: number;
    autoModelCandidates?: AutoModelCandidates;
    externalModelAdmission?: ExternalModelAdmission;
  },
  // files?: File[],
): Promise<ModelClientResult> {
  const selectedModelSelection =
    modelSelectionOverride ??
    (await resolveModelSelection({
      model: selectedModel,
      preferredEffortLevel:
        settings.modelEffortPreferences?.[getModelPreferenceKey(selectedModel)],
    }));
  const model = getAutoSidekickRuntimeModel(selectedModel);
  if (selectedModelSelection.connection === "pro" && !settings.enableTriadPro)
    throw new TriadError(
      "Enable Triad Pro before using Pro credits.",
      TriadErrorKind.Auth,
    );
  // A supplied connection is the source already accepted for this turn.
  // Auxiliary callers without one resolve their own concrete model here.
  const modelSelection = getAutoSidekickRuntimeModel(
    modelSelectionOverride?.connection
      ? selectedModelSelection
      : await resolveSubscriptionModel(selectedModelSelection, settings),
  );
  const connection = modelSelection.connection;
  if (
    connection === "api-key" &&
    model.provider === "auto" &&
    ["value", "free-pro"].includes(model.name)
  )
    throw new TriadError(
      "This Auto option requires Pro credits. Select Pro credits or choose an API-key or local model.",
      TriadErrorKind.Validation,
    );
  if (connection === "subscription") {
    if (modelSelection.provider === "claude-code") {
      return {
        modelClient: {
          model: new ClaudeCodeModel(
            modelSelection.name,
            subscriptionBillingKey(settings),
            context?.externalModelAdmission,
          ),
          getRuntimeModel: () => modelSelection,
        },
        runtimeModel: modelSelection,
        isEngineEnabled: false,
      };
    }
    if (modelSelection.provider !== "openai")
      throw new TriadError(
        "Subscription supports OpenAI models only. Choose a ChatGPT model.",
        TriadErrorKind.Validation,
      );
    return {
      modelClient: {
        model: await createCodexSubscriptionModel(
          modelSelection.name,
          subscriptionBillingKey(settings),
          context,
          settings.chatgptFastMode,
        ),
        builtinProviderId: "openai",
        getRuntimeModel: () => modelSelection,
      },
      runtimeModel: modelSelection,
      isEngineEnabled: false,
    };
  }
  const allProviders = await getLanguageModelProviders();

  const triadApiKey = settings.enableTriadPro
    ? getProviderApiKeyForRequest(
        settings.providerSettings?.auto?.apiKey?.value,
        "Triad",
      )
    : undefined;
  const isLocalProvider = ["ollama", "lmstudio"].includes(model.provider);
  const isTriadProEnabledForRequest = Boolean(
    triadApiKey && settings.enableTriadPro,
  );
  if (connection === "pro" && !isTriadProEnabledForRequest)
    throw new TriadError(
      "Enable Triad Pro before using Pro credits.",
      TriadErrorKind.Auth,
    );

  if (
    model.provider === "auto" &&
    model.name === AUTO_BALANCED_MODEL_NAME &&
    !isTriadProEnabledForRequest
  ) {
    throw new TriadError(
      "Auto (balanced) requires Triad Pro. Switch to another model or enable Triad Pro.",
      TriadErrorKind.Auth,
    );
  }

  // --- Handle specific provider ---
  const providerConfig = allProviders.find((p) => p.id === model.provider);

  if (!providerConfig) {
    throw new TriadError(
      `Configuration not found for provider: ${model.provider}`,
      TriadErrorKind.NotFound,
    );
  }

  if (isFreeProModel(model) && (!settings.enableTriadPro || !triadApiKey)) {
    throw new TriadError(
      "Triad Free requires an active Triad Pro API key. Switch to another model or enable Triad Pro.",
      TriadErrorKind.Auth,
    );
  }

  // Direct providers retain their transport while Engine bills reported usage.
  if (
    isTriadProEnabledForRequest &&
    model.provider !== "auto" &&
    (connection === "api-key" ||
      isLocalProvider ||
      providerConfig.type === "custom")
  ) {
    const regular = getRegularModelClient(
      model,
      settings,
      providerConfig,
      true,
    );
    return {
      ...regular,
      modelClient: {
        ...regular.modelClient,
        model: wrapExternalModelBilling(
          regular.modelClient.model,
          {
            connection: isLocalProvider ? "local" : "byok",
            modelProvider: model.provider,
          },
          triadApiKey!,
          context?.externalModelAdmission,
        ),
      },
      runtimeModel: model,
      isEngineEnabled: false,
    };
  }

  // Handle Triad Pro override
  if (
    isTriadProEnabledForRequest &&
    !isLocalProvider &&
    connection !== "api-key"
  ) {
    const triadEngineUrl = process.env.TRIAD_ENGINE_URL;
    // Check if the selected provider supports Triad Pro (has a gateway prefix) OR
    // we're using local engine.
    // IMPORTANT: some providers like OpenAI have an empty string gateway prefix,
    // so we do a nullish and not a truthy check here.
    if (providerConfig.gatewayPrefix != null || triadEngineUrl) {
      // Native tool-backed modes select and edit files themselves. Retired
      // engine-side Build options remain in stored settings only for backwards
      // compatibility and must not affect requests.
      const enableSmartFilesContext = false;
      const provider = createTriadEngine({
        apiKey: triadApiKey,
        baseURL: getTriadEngineBaseUrl(),
        ...getModelClientFetchOption(),
        triadOptions: {
          enableLazyEdits: false,
          enableSmartFilesContext,
          enableWebSearch: false,
        },
        settings,
        modelSelection,
      });

      logger.debug(
        `\x1b[1;97;44m Using Triad Pro API key for model: ${model.name} \x1b[0m`,
      );

      logger.debug(
        `\x1b[1;30;42m Using Triad Pro engine: ${triadEngineUrl ?? "<prod>"} \x1b[0m`,
      );

      // Do not use free variant (for openrouter).
      const modelName = model.name.split(":free")[0];
      const proModelClient = await getProModelClient({
        model,
        settings,
        provider,
        modelId: `${providerConfig.gatewayPrefix || ""}${modelName}`,
        context,
        autoModelCandidates: context?.autoModelCandidates,
      });

      return {
        modelClient: proModelClient,
        runtimeModel: model,
        isEngineEnabled:
          proModelClient.getRuntimeModel?.().connection !== "subscription",
        isSmartContextEnabled: enableSmartFilesContext,
      };
    } else {
      throw new TriadError(
        "This provider is not available through Pro credits. Select Your API keys in the Pro menu.",
        TriadErrorKind.Validation,
      );
    }
  }
  // Handle 'auto' provider by trying each model in AUTO_MODELS until one works
  if (model.provider === "auto") {
    if (model.name === "free") {
      const openRouterProvider = allProviders.find(
        (p) => p.id === "openrouter",
      );
      if (!openRouterProvider) {
        throw new TriadError(
          "OpenRouter provider not found",
          TriadErrorKind.NotFound,
        );
      }
      return {
        modelClient: {
          model: createFallback({
            models: await Promise.all(
              FREE_OPENROUTER_MODEL_NAMES.map(
                async (name: string) =>
                  (
                    await getModelClient(
                      { provider: "openrouter", name },
                      settings,
                      {
                        ...modelSelection,
                        provider: "openrouter",
                        name,
                        connection: "api-key",
                      },
                      context,
                    )
                  ).modelClient.model,
              ),
            ),
          }),
          builtinProviderId: "openrouter",
        },
        runtimeModel: model,
        isEngineEnabled: false,
      };
    }
    const aliases =
      model.name === AUTO_BALANCED_MODEL_NAME
        ? [AUTO_BALANCED_ALIAS]
        : AUTO_MODEL_ALIASES;
    const candidateProviders = new Set<string>();
    for (const autoModelAlias of aliases) {
      const resolvedModel = await resolveBuiltinModelAlias(autoModelAlias);
      if (!resolvedModel) {
        continue;
      }

      const providerInfo = allProviders.find(
        (p) => p.id === resolvedModel.providerId,
      );
      const envVarName = providerInfo?.envVarName;
      candidateProviders.add(providerInfo?.name ?? resolvedModel.providerId);

      const apiKey = getProviderApiKeyForRequest(
        settings.providerSettings?.[resolvedModel.providerId]?.apiKey?.value ||
          (envVarName ? getEnvVar(envVarName) : undefined),
        providerInfo?.name ?? resolvedModel.providerId,
      );

      if (apiKey) {
        logger.log(
          `Using provider: ${resolvedModel.providerId} model: ${resolvedModel.apiName}`,
        );
        if (
          resolvedModel.providerId === "openrouter" &&
          !isTriadProEnabledForRequest &&
          providerInfo
        ) {
          return {
            modelClient: getOpenRouterAutoFallbackModelClient({
              primaryModelName: resolvedModel.apiName,
              settings,
              providerConfig: providerInfo,
            }),
            runtimeModel: {
              provider: resolvedModel.providerId,
              name: resolvedModel.apiName,
            },
            isEngineEnabled: false,
          };
        }
        // Recursively call with the specific model found
        return await getModelClient(
          {
            provider: resolvedModel.providerId,
            name: resolvedModel.apiName,
            ...(connection ? { connection } : {}),
          },
          settings,
          {
            ...modelSelection,
            provider: resolvedModel.providerId,
            name: resolvedModel.apiName,
          },
          context,
        );
      }
    }
    // If no models have API keys, throw an error
    throw new TriadError(
      `No API key is available for ${model.name === AUTO_BALANCED_MODEL_NAME ? "Auto (balanced)" : "Auto"}. Configure an API key for ${[...candidateProviders].join(" or ") || "a supported provider"} in Settings, or select Pro credits.`,
      TriadErrorKind.Validation,
    );
  }
  const regular = getRegularModelClient(model, settings, providerConfig);
  return {
    ...regular,
    runtimeModel: model,
  };
}

function getOpenRouterAutoFallbackModelClient({
  primaryModelName,
  settings,
  providerConfig,
}: {
  primaryModelName: string;
  settings: UserSettings;
  providerConfig: LanguageModelProvider;
}): ModelClient {
  const modelNames = Array.from(
    new Set([primaryModelName, OPENROUTER_FREE_MODEL_NAME]),
  );

  return {
    model: createFallback({
      models: modelNames.map(
        (name) =>
          getRegularModelClient(
            { provider: "openrouter", name },
            settings,
            providerConfig,
          ).modelClient.model,
      ),
    }),
    builtinProviderId: "openrouter",
  };
}

async function getProModelClient({
  autoModelCandidates,
  model,
  settings,
  provider,
  modelId,
  context,
}: {
  model: LargeLanguageModel;
  settings: UserSettings;
  provider: TriadEngineProvider;
  modelId: string;
  context?: { chatId: number; externalModelAdmission?: ExternalModelAdmission };
  autoModelCandidates?: AutoModelCandidates;
}): Promise<ModelClient> {
  if (isFreeProModel(model)) {
    return {
      model: provider.freeChatModel(FREE_PRO_MODEL_NAME, {
        providerId: model.provider,
      }),
      builtinProviderId: model.provider,
    };
  }

  if (model.provider === "auto" && model.name === AUTO_BALANCED_MODEL_NAME) {
    const candidate = await resolveAutoModelCandidate(
      AUTO_BALANCED_ALIAS,
      settings,
      autoModelCandidates,
    );
    if (!candidate) {
      throw new TriadError(
        "Auto (balanced) could not be resolved from the model catalog",
        TriadErrorKind.External,
      );
    }
    const { resolvedModel, selection } = candidate;

    const providers = await getLanguageModelProviders();
    const resolvedProvider = providers.find(
      (providerInfo) => providerInfo.id === resolvedModel.providerId,
    );
    if (!resolvedProvider) {
      throw new TriadError(
        `Configuration not found for provider: ${resolvedModel.providerId}`,
        TriadErrorKind.NotFound,
      );
    }

    if (resolvedModel.apiProtocol !== "responses") {
      throw new TriadError(
        "Auto (balanced) must use the Responses API according to the model catalog",
        TriadErrorKind.External,
      );
    }

    const resolvedModelId = `${resolvedProvider.gatewayPrefix || ""}${resolvedModel.apiName}`;

    const resolved = await createResolvedAliasClient({
      provider,
      resolvedModel,
      modelId: resolvedModelId,
      selection,
      settings,
      context,
    });
    return {
      model: resolved.model,
      builtinProviderId: resolvedModel.providerId,
      getRuntimeModel: () => resolved.selection,
    };
  }

  if (model.provider === "auto" && model.name === "auto") {
    const providers = await getLanguageModelProviders();
    const fallbackEntries = await Promise.all(
      AUTO_TRIAD_PRO_MODEL_ALIASES.map(async (aliasId) => {
        const candidate = await resolveAutoModelCandidate(
          aliasId,
          settings,
          autoModelCandidates,
        );
        if (!candidate) {
          return null;
        }
        const { resolvedModel, selection } = candidate;

        const resolvedProvider = providers.find(
          (providerInfo) => providerInfo.id === resolvedModel.providerId,
        );
        const resolvedModelId = `${
          resolvedProvider?.gatewayPrefix || ""
        }${resolvedModel.apiName}`;

        const resolved = await createResolvedAliasClient({
          provider,
          resolvedModel,
          modelId: resolvedModelId,
          selection,
          settings,
          context,
        });

        // The stream's call options are computed for the PRIMARY selection, so
        // give each chain entry the options it would have received had IT been
        // selected: its own temperature and output cap from the catalog.
        // Provider-family thinking options are already injected by the Triad
        // Engine fetch wrapper from this entry's providerId; adding e.g.
        // providerOptions.google here would be ignored because these AI SDK
        // model instances read the triad-engine provider-options key.
        const chainModelSelection = {
          provider: resolvedModel.providerId,
          name: resolvedModel.apiName,
        };
        const [temperature, maxOutputTokens] = await Promise.all([
          getTemperature(chainModelSelection),
          getMaxTokens(chainModelSelection),
        ]);
        return {
          model: resolved.model,
          selection: resolved.selection,
          callOptions: {
            temperature,
            maxOutputTokens,
          },
        };
      }),
    );

    const validEntries = fallbackEntries.filter((entry) => entry !== null);
    if (validEntries.length === 0) {
      throw new TriadError(
        "No auto-mode models could be resolved from the catalog",
        TriadErrorKind.External,
      );
    }

    const fallback = createFallback({
      models: validEntries.map((entry) => entry.model),
      modelCallOptions: validEntries.map((entry) => entry.callOptions),
      allowFallback: validEntries.map(
        (entry) => entry.selection.connection !== "subscription",
      ),
    });
    return {
      // We need to do the fallback here (and not server-side)
      // because GPT-5* models need to use responses API to get
      // full functionality (e.g. thinking summaries).
      model: fallback,
      getRuntimeModel: () =>
        validEntries.find(
          (entry) =>
            typeof entry.model !== "string" &&
            typeof fallback !== "string" &&
            entry.model.modelId === fallback.modelId,
        )!.selection,
      // Using openAI as the default provider.
      // TODO: we should remove this and rely on the provider id passed into the provider().
      builtinProviderId: "openai",
    };
  }
  if (usesOpenAIResponsesApi(model)) {
    return {
      model: provider.responses(modelId, {
        providerId: "openai",
      }),
      builtinProviderId: model.provider,
    };
  }
  if (model.provider === "anthropic") {
    return {
      model: provider.anthropic(modelId, { providerId: model.provider }),
      builtinProviderId: model.provider,
    };
  }
  return {
    model: provider(modelId, { providerId: model.provider }),
    builtinProviderId: model.provider,
  };
}

function getRegularModelClient(
  model: LargeLanguageModel,
  settings: UserSettings,
  providerConfig: LanguageModelProvider,
  includeUsage = false,
): {
  modelClient: ModelClient;
  backupModelClients: ModelClient[];
} {
  const providerId = providerConfig.id;
  // Get API key for the specific provider. Azure is handled in its own branch
  // because it has additional config and test-mode bypass behavior.
  const apiKey =
    providerId === "azure"
      ? undefined
      : getProviderApiKeyForRequest(
          settings.providerSettings?.[model.provider]?.apiKey?.value ||
            (providerConfig.envVarName
              ? getEnvVar(providerConfig.envVarName)
              : undefined),
          providerConfig.name ?? providerConfig.id,
        );
  // Create client based on provider ID or type
  switch (providerId) {
    case "openai": {
      const provider = createOpenAI({
        apiKey,
        ...getModelClientFetchOption(),
      });
      return {
        modelClient: {
          model: provider.responses(model.name),
          builtinProviderId: providerId,
        },
        backupModelClients: [],
      };
    }
    case "anthropic": {
      const provider = createAnthropic({
        apiKey,
        fetch: withAnthropicPreservedThinking(
          getModelClientFetchOption().fetch,
        ),
      });
      return {
        modelClient: {
          model: provider(model.name),
          builtinProviderId: providerId,
        },
        backupModelClients: [],
      };
    }
    case "xai": {
      const provider = createXai({
        apiKey,
        ...getModelClientFetchOption(),
      });
      return {
        modelClient: {
          model: provider(model.name),
          builtinProviderId: providerId,
        },
        backupModelClients: [],
      };
    }
    case "google": {
      const provider = createGoogle({
        apiKey,
        ...getModelClientFetchOption(),
      });
      return {
        modelClient: {
          model: provider(model.name),
          builtinProviderId: providerId,
        },
        backupModelClients: [],
      };
    }
    case "vertex": {
      // Vertex uses Google service account credentials with project/location
      const vertexSettings = settings.providerSettings?.[
        model.provider
      ] as VertexProviderSetting;
      const project = vertexSettings?.projectId;
      const location = vertexSettings?.location;
      const serviceAccountKey = vertexSettings?.serviceAccountKey?.value;

      // Use a baseURL that does NOT pin to publishers/google so that
      // full publisher model IDs (e.g. publishers/deepseek-ai/models/...) work.
      const regionHost = `${location === "global" ? "" : `${location}-`}aiplatform.googleapis.com`;
      const baseURL = `https://${regionHost}/v1/projects/${project}/locations/${location}`;
      const provider = createGoogleVertex({
        project,
        location,
        baseURL,
        ...getModelClientFetchOption(),
        googleAuthOptions: serviceAccountKey
          ? {
              // Expecting the user to paste the full JSON of the service account key
              credentials: JSON.parse(serviceAccountKey),
            }
          : undefined,
      });
      return {
        modelClient: {
          // For built-in Google models on Vertex, the path must include
          // publishers/google/models/<model>. For partner MaaS models the
          // full publisher path is already included.
          model: provider(
            model.name.includes("/")
              ? model.name
              : `publishers/google/models/${model.name}`,
          ),
          builtinProviderId: providerId,
        },
        backupModelClients: [],
      };
    }
    case "openrouter": {
      const provider = createOpenAICompatible({
        name: "openrouter",
        includeUsage,
        baseURL: "https://openrouter.ai/api/v1",
        apiKey,
        headers: getOpenRouterAppAttributionHeaders(),
        ...getModelClientFetchOption(),
      });
      return {
        modelClient: {
          model: provider(model.name),
          builtinProviderId: providerId,
        },
        backupModelClients: [],
      };
    }
    case "azure": {
      // Check if we're in e2e testing mode
      const testAzureBaseUrl = getEnvVar("TEST_AZURE_BASE_URL");

      if (testAzureBaseUrl) {
        // Use fake server for e2e testing
        logger.info(`Using test Azure base URL: ${testAzureBaseUrl}`);
        const provider = createOpenAICompatible({
          name: "azure-test",
          includeUsage,
          baseURL: testAzureBaseUrl,
          apiKey: "fake-api-key-for-testing",
          ...getModelClientFetchOption(),
        });
        return {
          modelClient: {
            model: provider(model.name),
            builtinProviderId: providerId,
          },
          backupModelClients: [],
        };
      }

      const azureSettings = settings.providerSettings?.azure as
        | AzureProviderSetting
        | undefined;
      const azureApiKeyFromSettings = normalizeProviderApiKeyInput(
        azureSettings?.apiKey?.value,
      );
      const azureResourceNameFromSettings = (
        azureSettings?.resourceName ?? ""
      ).trim();
      const envResourceName = (getEnvVar("AZURE_RESOURCE_NAME") ?? "").trim();
      const envAzureApiKey = normalizeProviderApiKeyInput(
        getEnvVar("AZURE_API_KEY"),
      );

      const resourceName = azureResourceNameFromSettings || envResourceName;
      const azureApiKey = getProviderApiKeyForRequest(
        azureApiKeyFromSettings || envAzureApiKey,
        providerConfig.name ?? providerConfig.id,
      );

      if (!resourceName) {
        throw new Error(
          "Azure OpenAI resource name is required. Provide it in Settings or set the AZURE_RESOURCE_NAME environment variable.",
        );
      }

      if (!azureApiKey) {
        throw new Error(
          "Azure OpenAI API key is required. Provide it in Settings or set the AZURE_API_KEY environment variable.",
        );
      }

      const provider = createAzure({
        resourceName,
        apiKey: azureApiKey,
        ...getModelClientFetchOption(),
      });

      return {
        modelClient: {
          model: provider(model.name),
          builtinProviderId: providerId,
          reasoningEffortProviderId: "azure",
        },
        backupModelClients: [],
      };
    }
    case "ollama": {
      const provider = createOllamaProvider({
        baseURL: getOllamaApiUrl(),
        includeUsage,
        ...getModelClientFetchOption(),
      });
      return {
        modelClient: {
          model: provider(model.name),
          builtinProviderId: providerId,
          reasoningEffortProviderId: "ollama",
        },
        backupModelClients: [],
      };
    }
    case "lmstudio": {
      // LM Studio uses OpenAI compatible API
      const baseURL = providerConfig.apiBaseUrl || getLmStudioBaseUrl() + "/v1";
      const provider = createOpenAICompatible({
        name: "lmstudio",
        includeUsage,
        baseURL,
        ...getModelClientFetchOption(),
      });
      return {
        modelClient: {
          model: provider(model.name),
          builtinProviderId: providerId,
          reasoningEffortProviderId: "lmstudio",
        },
        backupModelClients: [],
      };
    }
    case "bedrock": {
      // AWS Bedrock supports API key authentication using AWS_BEARER_TOKEN_BEDROCK
      // See: https://sdk.vercel.ai/providers/ai-sdk-providers/amazon-bedrock#api-key-authentication
      const provider = createAmazonBedrock({
        apiKey: apiKey,
        region: getEnvVar("AWS_REGION") || "us-east-1",
        ...getModelClientFetchOption(),
      });
      return {
        modelClient: {
          model: provider(model.name),
          builtinProviderId: providerId,
        },
        backupModelClients: [],
      };
    }
    case "minimax": {
      const provider = createOpenAICompatible({
        name: "minimax",
        includeUsage,
        baseURL: "https://api.minimax.io/v1",
        apiKey,
        ...getModelClientFetchOption(),
      });
      return {
        modelClient: {
          model: provider(model.name),
          builtinProviderId: providerId,
        },
        backupModelClients: [],
      };
    }
    default: {
      // Handle custom providers
      if (providerConfig.type === "custom") {
        if (!providerConfig.apiBaseUrl) {
          throw new Error(
            `Custom provider ${model.provider} is missing the API Base URL.`,
          );
        }
        // Assume custom providers are OpenAI compatible for now
        const provider = createOpenAICompatible({
          name: providerConfig.id,
          includeUsage,
          baseURL: providerConfig.apiBaseUrl,
          apiKey,
          ...getModelClientFetchOption(),
        });
        return {
          modelClient: {
            model: provider(model.name),
            builtinProviderId: providerConfig.id,
            reasoningEffortProviderId: providerConfig.id,
          },
          backupModelClients: [],
        };
      }
      // If it's not a known ID and not type 'custom', it's unsupported
      throw new TriadError(
        `Unsupported model provider: ${model.provider}`,
        TriadErrorKind.Validation,
      );
    }
  }
}

function getProviderApiKeyForRequest(
  value: string | null | undefined,
  providerDisplayName: string,
): string | undefined {
  const normalizedValue = normalizeProviderApiKeyInput(value);
  if (!normalizedValue) {
    return undefined;
  }
  const invalidCharacter = findInvalidProviderApiKeyCharacter(normalizedValue);
  if (invalidCharacter) {
    throw new TriadError(
      formatInvalidProviderApiKeyMessage(providerDisplayName, invalidCharacter),
      TriadErrorKind.Validation,
    );
  }
  return normalizedValue;
}
