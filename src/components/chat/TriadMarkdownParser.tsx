import { ClaudeCodeToolCard } from "./ClaudeCodeToolCard";
import React, { useDeferredValue, useMemo, useRef } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

import { TriadWrite } from "./TriadWrite";
import { TriadRename } from "./TriadRename";
import { TriadCopy } from "./TriadCopy";
import { TriadDelete } from "./TriadDelete";
import { TriadAddDependency } from "./TriadAddDependency";
import { TriadExecuteSql } from "./TriadExecuteSql";
import { TriadLogs } from "./TriadLogs";
import { TriadGrep } from "./TriadGrep";
import { TriadSearchChats } from "./TriadSearchChats";
import { TriadReadChat } from "./TriadReadChat";
import { TriadExploreCode } from "./TriadExploreCode";
import { TriadExploreChatHistory } from "./TriadExploreChatHistory";
import { TriadAddIntegration } from "./TriadAddIntegration";
import { TriadSuggestPlugin } from "./TriadSuggestPlugin";
import { TriadEnableNitro } from "./TriadEnableNitro";
import { TriadEdit } from "./TriadEdit";
import { TriadSearchReplace } from "./TriadSearchReplace";
import { TriadCodebaseContext } from "./TriadCodebaseContext";
import { TriadThink } from "./TriadThink";
import { CodeHighlight } from "./CodeHighlight";
import { useAtomValue } from "jotai";
import { selectedChatIdAtom } from "@/atoms/chatAtoms";
import {
  useChatStreamPreview,
  useChatStreamState,
} from "@/hooks/useChatStream";
import { isStreamActive } from "@/chat_stream/transition";
import { CustomTagState } from "./stateTypes";
import { TriadOutput } from "./TriadOutput";
import { TriadProblemSummary } from "./TriadProblemSummary";
import { TriadSecurityFinding } from "./TriadSecurityFinding";
import { ipc } from "@/ipc/types";
import { TriadMcpToolCall } from "./TriadMcpToolCall";
import { TriadMcpToolResult } from "./TriadMcpToolResult";
import {
  buildMcpPairing,
  EMPTY_MCP_PAIRING,
  type McpPairing,
  type CustomTagBlock,
} from "./mcpPairing";
import { TriadMcpToolSearch } from "./TriadMcpToolSearch";
import { TriadMcpToolSchema } from "./TriadMcpToolSchema";
import { TriadWebSearchResult } from "./TriadWebSearchResult";
import { TriadWebSearch } from "./TriadWebSearch";
import { TriadWebCrawl } from "./TriadWebCrawl";
import { TriadWebFetch } from "./TriadWebFetch";
import { TriadImageGeneration } from "./TriadImageGeneration";
import { TriadCodeSearchResult } from "./TriadCodeSearchResult";
import { TriadCodeSearch } from "./TriadCodeSearch";
import { TriadRead } from "./TriadRead";
import { TriadListFiles } from "./TriadListFiles";
import { TriadDatabaseSchema } from "./TriadDatabaseSchema";
import { TriadDbTableSchema } from "./TriadDbTableSchema";
import { TriadSupabaseProjectInfo } from "./TriadSupabaseProjectInfo";
import { TriadNeonProjectInfo } from "./TriadNeonProjectInfo";
import { TriadStatus } from "./TriadStatus";
import { TriadCompaction } from "./TriadCompaction";
import { TriadWritePlan } from "./TriadWritePlan";
import { TriadExitPlan } from "./TriadExitPlan";
import { TriadQuestionnaire } from "./TriadQuestionnaire";
import { TriadStepLimit } from "./TriadStepLimit";
import { TriadAppBlueprintCard } from "./TriadAppBlueprintCard";
import { TriadTestAssertionsCard } from "./TriadTestAssertionsCard";
import { TriadReadGuide } from "./TriadReadGuide";
import { TriadScript } from "./TriadScript";
import { TriadGit } from "./TriadGit";
import { TriadSubagent } from "./TriadSubagent";
import { mapActionToButton } from "./ChatInput";
import { SuggestedAction } from "@/lib/schemas";
import { FixAllErrorsButton } from "./FixAllErrorsButton";
import {
  advanceParser,
  type Block,
  getOpenBlock,
  initialParserState,
  parseFullMessage,
  type ParserState,
} from "@/lib/streamingMessageParser";

interface TriadMarkdownParserProps {
  content: string;
  messageId?: number;
  showStreamingPreview?: boolean;
}

const customLink = ({
  node: _node,
  ...props
}: {
  node?: any;
  [key: string]: any;
}) => (
  <a
    {...props}
    onClick={(e) => {
      const url = props.href;
      if (url) {
        e.preventDefault();
        ipc.system.openExternalUrl(url);
      }
    }}
  />
);

export const VanillaMarkdownParser = ({ content }: { content: string }) => {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      components={{
        code: CodeHighlight,
        a: customLink,
      }}
    >
      {content}
    </ReactMarkdown>
  );
};

/**
 * Custom component to parse markdown content with Triad-specific tags.
 *
 * The block list is sourced from a component-local incremental parser. Completed
 * blocks keep referential identity across streaming chunks, so React.memo can
 * skip prior blocks and leave only the open trailing block to re-render.
 */
export const TriadMarkdownParser: React.FC<TriadMarkdownParserProps> = ({
  content,
  messageId,
  showStreamingPreview = false,
}) => {
  const chatId = useAtomValue(selectedChatIdAtom);
  const streamState = useChatStreamState(chatId ?? undefined) ?? {
    type: "idle",
  };
  const isStreaming = isStreamActive(streamState);
  const deferredContent = useDeferredValue(content);
  const contentToParse = isStreaming ? deferredContent : content;

  // Component-local parser cache. Closed-block refs stay stable across chunks
  // so MemoClosedBlocks can skip its subtree; only the open trailing block
  // changes shape per chunk. On prefix-mismatch (full-message replace, etc.)
  // we restart from initialParserState — same correctness as a one-shot parse.
  //
  // Note: we write to parserCacheRef inside useMemo. React docs flag this as
  // a side effect during render; in practice the cache is purely advisory and
  // advanceParser is deterministic on (state, content), so the worst case
  // (StrictMode dev double-render, discarded concurrent render) is a wasted
  // re-parse, not a correctness issue.
  const parserCacheRef = useRef<{
    messageId?: number;
    content: string;
    state: ParserState;
  } | null>(null);

  const parserState = useMemo(() => {
    const cached = parserCacheRef.current;
    if (
      cached &&
      cached.messageId === messageId &&
      contentToParse.startsWith(cached.content)
    ) {
      const state = advanceParser(cached.state, contentToParse);
      parserCacheRef.current = { messageId, content: contentToParse, state };
      return state;
    }
    const state = advanceParser(initialParserState(), contentToParse);
    parserCacheRef.current = { messageId, content: contentToParse, state };
    return state;
  }, [messageId, contentToParse]);

  const closedBlocks = parserState.blocks;
  const openBlock = getOpenBlock(parserState);

  // Pair MCP tool-call blocks with their tool-result blocks by call-id so the
  // renderer can collapse the two into one card. Keyed on `closedBlocks`, which
  // only changes when a block closes (not per streamed token), so the scan
  // stays off the streaming hot path.
  const mcpPairing = useMemo(
    () => buildMcpPairing(closedBlocks),
    [closedBlocks],
  );

  // The button is hidden while streaming, so avoid scanning the block list on
  // every chunk. Do the full scan only for settled content.
  const { errorMessages, errorCount, lastErrorIndex } = useMemo(() => {
    if (isStreaming) {
      return EMPTY_ERROR_SCAN;
    }
    const errors: string[] = [];
    let lastIndex = -1;
    closedBlocks.forEach((block, index) => {
      if (
        block.kind === "custom-tag" &&
        block.tag === "triad-output" &&
        block.attributes.type === "error"
      ) {
        const msg = block.attributes.message?.trim();
        if (msg) {
          errors.push(msg);
          lastIndex = index;
        }
      }
    });
    return {
      errorMessages: errors,
      errorCount: errors.length,
      lastErrorIndex: lastIndex,
    };
  }, [closedBlocks, isStreaming]);

  const showFixAll =
    errorCount > 1 && !isStreaming && chatId !== null && chatId !== undefined;

  return (
    <>
      <MemoClosedBlocks
        blocks={closedBlocks}
        lastErrorIndex={lastErrorIndex}
        errorMessages={errorMessages}
        showFixAll={showFixAll}
        chatId={chatId ?? null}
        resultByCallId={mcpPairing.resultByCallId}
        callIds={mcpPairing.callIds}
        isStreaming={isStreaming}
      />
      {openBlock ? renderOpenBlock(openBlock, isStreaming, mcpPairing) : null}
      {showStreamingPreview && chatId !== null && chatId !== undefined && (
        <StreamingPreviewBlocks chatId={chatId} isStreaming={isStreaming} />
      )}
    </>
  );
};

// Stable ref for the "nothing to scan" return path so MemoClosedBlocks's
// memo doesn't invalidate every render during streaming.
const EMPTY_ERROR_SCAN: {
  errorMessages: string[];
  errorCount: number;
  lastErrorIndex: number;
} = { errorMessages: [], errorCount: 0, lastErrorIndex: -1 };

function StreamingPreviewBlocks({
  chatId,
  isStreaming,
}: {
  chatId: number;
  isStreaming: boolean;
}) {
  const previewXml = useChatStreamPreview(chatId);
  const previewBlocks = useMemo<Block[] | null>(() => {
    if (!previewXml) return null;
    return parseFullMessage(previewXml).blocks;
  }, [previewXml]);

  const previewPairing = useMemo(
    () => (previewBlocks ? buildMcpPairing(previewBlocks) : EMPTY_MCP_PAIRING),
    [previewBlocks],
  );

  if (!previewBlocks) return null;

  return (
    <>
      {previewBlocks.map((block) => (
        <React.Fragment key={`preview-${block.id}`}>
          {renderOpenBlock(block, isStreaming, previewPairing)}
        </React.Fragment>
      ))}
    </>
  );
}

function renderBlock(block: Block, isStreaming: boolean): React.ReactNode {
  if (block.kind === "markdown") {
    return block.content ? <MemoMarkdown content={block.content} /> : null;
  }
  return <MemoBlockCustomTag block={block} isStreaming={isStreaming} />;
}

// Render the trailing open block, accounting for MCP pairing: an open
// tool-call shows as a pending card; an open tool-result whose call already
// has a card is hidden (the call card will absorb it once it closes).
function renderOpenBlock(
  block: Block,
  isStreaming: boolean,
  pairing: McpPairing,
): React.ReactNode {
  if (block.kind === "custom-tag") {
    const callId = block.attributes["call-id"];
    if (callId && block.tag === "triad-mcp-tool-call") {
      return (
        <MemoMcpToolPair
          callBlock={block}
          resultBlock={pairing.resultByCallId.get(callId)}
          isStreaming={isStreaming}
        />
      );
    }
    if (
      callId &&
      block.tag === "triad-mcp-tool-result" &&
      pairing.callIds.has(callId)
    ) {
      return null;
    }
  }
  return renderBlock(block, isStreaming);
}

// Render a closed block, collapsing MCP call/result pairs into one card and
// hiding the standalone result block that the call card now renders.
function renderClosedBlock(
  block: Block,
  {
    resultByCallId,
    callIds,
    isStreaming,
  }: {
    resultByCallId: Map<string, CustomTagBlock>;
    callIds: Set<string>;
    isStreaming: boolean;
  },
): React.ReactNode {
  if (block.kind === "custom-tag") {
    const callId = block.attributes["call-id"];
    if (callId && block.tag === "triad-mcp-tool-call") {
      return (
        <MemoMcpToolPair
          callBlock={block}
          resultBlock={resultByCallId.get(callId)}
          isStreaming={isStreaming}
        />
      );
    }
    // Hide the standalone result only when its call is on screen to absorb it;
    // an unmatched result still renders on its own.
    if (
      callId &&
      block.tag === "triad-mcp-tool-result" &&
      callIds.has(callId)
    ) {
      return null;
    }
  }
  return renderBlock(block, false);
}

// One card for an MCP tool call + its result. Memoizes on both block refs;
// once the result is present the card is "finished" regardless of streaming,
// so isStreaming is only compared while still waiting for a result.
const MemoMcpToolPair = React.memo(
  function MemoMcpToolPair({
    callBlock,
    resultBlock,
    isStreaming,
  }: {
    callBlock: CustomTagBlock;
    resultBlock: CustomTagBlock | undefined;
    isStreaming: boolean;
  }) {
    const isError = resultBlock?.attributes["is-error"] === "true";
    const state: CustomTagState = !resultBlock
      ? isStreaming
        ? "pending"
        : "aborted"
      : isError
        ? "aborted"
        : "finished";
    return (
      <TriadMcpToolCall
        node={{
          properties: {
            serverName: callBlock.attributes.server || "",
            toolName: callBlock.attributes.tool || "",
            autoApprovedReason:
              callBlock.attributes["auto-approved-reason"] || "",
          },
        }}
        resultContent={resultBlock?.content}
        state={state}
        isError={isError}
      >
        {callBlock.content}
      </TriadMcpToolCall>
    );
  },
  (prev, next) =>
    prev.callBlock === next.callBlock &&
    prev.resultBlock === next.resultBlock &&
    (next.resultBlock != null || prev.isStreaming === next.isStreaming),
);

// Memoized wrapper for closed blocks. Memo hits when blocks ref + error
// props are unchanged, so the closed-block subtree is skipped per chunk.
// Closed children also memo on `prev.block === next.block` and skip their
// subtrees on commit chunks.
const MemoClosedBlocks = React.memo(function MemoClosedBlocks({
  blocks,
  lastErrorIndex,
  errorMessages,
  showFixAll,
  chatId,
  resultByCallId,
  callIds,
  isStreaming,
}: {
  blocks: Block[];
  lastErrorIndex: number;
  errorMessages: string[];
  showFixAll: boolean;
  chatId: number | null;
  resultByCallId: Map<string, CustomTagBlock>;
  callIds: Set<string>;
  isStreaming: boolean;
}) {
  // Hoisted once per render rather than allocated per block in the map.
  const mcpCtx = { resultByCallId, callIds, isStreaming };
  return (
    <>
      {blocks.map((block, index) => (
        <React.Fragment key={block.id}>
          {renderClosedBlock(block, mcpCtx)}
          {showFixAll &&
            index === lastErrorIndex &&
            chatId !== null &&
            chatId !== undefined && (
              <div className="mt-3 w-full flex">
                <FixAllErrorsButton
                  errorMessages={errorMessages}
                  chatId={chatId}
                />
              </div>
            )}
        </React.Fragment>
      ))}
    </>
  );
});

// Module-level constants so MemoMarkdown never gets fresh refs for these
// props, which would defeat ReactMarkdown's internal prop-equality checks.
const REMARK_PLUGINS = [remarkGfm];
const MARKDOWN_COMPONENTS = { code: CodeHighlight, a: customLink };

// Memoized markdown piece. Without this, ReactMarkdown re-parses every
// completed segment's text into an AST on every streaming chunk.
const MemoMarkdown = React.memo(function MemoMarkdown({
  content,
}: {
  content: string;
}) {
  return (
    <ReactMarkdown
      remarkPlugins={REMARK_PLUGINS}
      components={MARKDOWN_COMPONENTS}
    >
      {content}
    </ReactMarkdown>
  );
});

// Memoized custom-tag block. The incremental parser preserves the Block
// reference for any completed (closed) tag across streaming patches, so
// referential equality on `block` is sufficient — completed blocks
// short-circuit and skip renderCustomTag entirely.
const MemoBlockCustomTag = React.memo(
  function MemoBlockCustomTag({
    block,
    isStreaming,
  }: {
    block: CustomTagBlock;
    isStreaming: boolean;
  }) {
    return <>{renderCustomTag(block, { isStreaming })}</>;
  },
  (prev, next) =>
    prev.block === next.block &&
    // Completed tags ignore isStreaming (getState returns "finished"
    // regardless), so skip the check to avoid one-time re-renders of every
    // completed tag when streaming ends.
    (prev.block.inProgress === false || prev.isStreaming === next.isStreaming),
);

function getState({
  isStreaming,
  inProgress,
  explicitState,
}: {
  isStreaming?: boolean;
  inProgress?: boolean;
  explicitState?: string;
}): CustomTagState {
  if (
    explicitState === "aborted" ||
    explicitState === "error" ||
    explicitState === "finished" ||
    explicitState === "warning"
  ) {
    return explicitState;
  }
  if (explicitState === "in-progress" || explicitState === "pending") {
    return "pending";
  }
  if (!inProgress) {
    return "finished";
  }
  return isStreaming ? "pending" : "aborted";
}

/**
 * Render a custom tag based on its type
 */
function renderCustomTag(
  block: CustomTagBlock,
  { isStreaming }: { isStreaming: boolean },
): React.ReactNode {
  const { tag, attributes, content, inProgress } = block;

  switch (tag) {
    case "triad-subagent": {
      const subagentChatId = Number(attributes["chat-id"]);
      if (!Number.isSafeInteger(subagentChatId)) return null;
      return (
        <TriadSubagent
          chatId={subagentChatId}
          threadId={attributes["thread-id"] || ""}
          persona={attributes.persona || "agent"}
          taskName={attributes["task-name"] || "Sub-agent task"}
          renderActivity={(xml, activityId) => (
            <TriadMarkdownParser content={xml} messageId={activityId} />
          )}
        />
      );
    }
    case "triad-read":
      return (
        <TriadRead
          node={{
            properties: {
              path: attributes.path || "",
              startLine: attributes.start_line || "",
              endLine: attributes.end_line || "",
              appName: attributes.app_name || "",
            },
          }}
        >
          {content}
        </TriadRead>
      );
    case "triad-git":
      return (
        <TriadGit
          node={{
            properties: {
              ...attributes,
              state: getState({ isStreaming, inProgress }),
            },
          }}
        >
          {content}
        </TriadGit>
      );
    case "triad-web-search":
      return (
        <TriadWebSearch
          node={{
            properties: {
              query: attributes.query || "",
              state: getState({ isStreaming, inProgress }),
            },
          }}
        >
          {content}
        </TriadWebSearch>
      );
    case "triad-search-chats":
      return (
        <TriadSearchChats
          node={{
            properties: {
              query: attributes.query || "",
              indexStatus: attributes["index-status"] || "",
              resultCount: attributes["result-count"],
              state: getState({
                isStreaming,
                inProgress,
                explicitState: attributes.state as CustomTagState,
              }),
            },
          }}
        >
          {content}
        </TriadSearchChats>
      );
    case "triad-read-chat":
      return (
        <TriadReadChat
          node={{
            properties: {
              chatId: attributes["chat-id"] || "",
              title: attributes.title || "",
              range: attributes.range || "",
              state: getState({
                isStreaming,
                inProgress,
                explicitState: attributes.state as CustomTagState,
              }),
            },
          }}
        >
          {content}
        </TriadReadChat>
      );
    case "triad-web-crawl":
      return (
        <TriadWebCrawl
          node={{
            properties: {},
          }}
        >
          {content}
        </TriadWebCrawl>
      );
    case "triad-web-fetch":
      return (
        <TriadWebFetch
          node={{
            properties: {
              state: getState({ isStreaming, inProgress }),
            },
          }}
        >
          {content}
        </TriadWebFetch>
      );
    case "triad-code-search":
      return (
        <TriadCodeSearch
          node={{
            properties: {
              query: attributes.query || "",
              state: getState({
                isStreaming,
                inProgress,
                explicitState: attributes.state,
              }),
              appName: attributes.app_name || "",
            },
          }}
        >
          {content}
        </TriadCodeSearch>
      );
    case "triad-code-search-result":
      return (
        <TriadCodeSearchResult
          node={{
            properties: {},
          }}
        >
          {content}
        </TriadCodeSearchResult>
      );
    case "triad-web-search-result":
      return (
        <TriadWebSearchResult
          node={{
            properties: {
              state: getState({ isStreaming, inProgress }),
            },
          }}
        >
          {content}
        </TriadWebSearchResult>
      );
    case "think":
      return (
        <TriadThink
          node={{
            properties: {
              state: getState({ isStreaming, inProgress }),
            },
          }}
        >
          {content}
        </TriadThink>
      );
    // "triad-generate-test" is legacy: no longer emitted, but historical chats
    // still contain it. Both tags carry a path/description and a file body, so
    // the old test cards render as plain file-write cards instead of raw markup.
    case "triad-generate-test":
    case "triad-write":
      return (
        <TriadWrite
          node={{
            properties: {
              path: attributes.path || "",
              description: attributes.description || "",
              state: getState({
                isStreaming,
                inProgress,
                explicitState: attributes.state,
              }),
            },
          }}
        >
          {content}
        </TriadWrite>
      );

    case "triad-rename":
      return (
        <TriadRename
          node={{
            properties: {
              from: attributes.from || "",
              to: attributes.to || "",
            },
          }}
        >
          {content}
        </TriadRename>
      );

    case "triad-copy":
      return (
        <TriadCopy
          node={{
            properties: {
              from: attributes.from || "",
              to: attributes.to || "",
              description: attributes.description || "",
              state: getState({ isStreaming, inProgress }),
            },
          }}
        >
          {content}
        </TriadCopy>
      );

    case "triad-delete":
      return (
        <TriadDelete
          node={{
            properties: {
              path: attributes.path || "",
            },
          }}
        >
          {content}
        </TriadDelete>
      );

    case "triad-add-dependency":
      return (
        <TriadAddDependency
          node={{
            properties: {
              packages: attributes.packages || "",
            },
          }}
        >
          {content}
        </TriadAddDependency>
      );

    case "triad-execute-sql":
      return (
        <TriadExecuteSql
          node={{
            properties: {
              state: getState({ isStreaming, inProgress }),
              description: attributes.description || "",
            },
          }}
        >
          {content}
        </TriadExecuteSql>
      );

    case "triad-read-logs":
      return (
        <TriadLogs
          node={{
            properties: {
              state: getState({ isStreaming, inProgress }),
              time: attributes.time || "",
              type: attributes.type || "",
              level: attributes.level || "",
              count: attributes.count || "",
            },
          }}
        >
          {content}
        </TriadLogs>
      );

    case "triad-grep":
      return (
        <TriadGrep
          node={{
            properties: {
              state: getState({
                isStreaming,
                inProgress,
                explicitState: attributes.state,
              }),
              query: attributes.query || "",
              include: attributes.include || "",
              exclude: attributes.exclude || "",
              "case-sensitive": attributes["case-sensitive"] || "",
              count: attributes.count || "",
              total: attributes.total || "",
              truncated: attributes.truncated || "",
              appName: attributes.app_name || "",
            },
          }}
        >
          {content}
        </TriadGrep>
      );

    case "triad-explore-chat-history":
      return (
        <TriadExploreChatHistory
          node={{
            properties: {
              state: getState({ isStreaming, inProgress }),
              query: attributes.query || "",
              chats: attributes.chats || "",
              evidence: attributes.evidence || "",
              outcome: attributes.outcome || "",
            },
          }}
        >
          {content}
        </TriadExploreChatHistory>
      );

    case "triad-explore-code":
      return (
        <TriadExploreCode
          node={{
            properties: {
              state: getState({
                isStreaming,
                inProgress,
                explicitState: attributes.state,
              }),
              query: attributes.query || "",
              appName: attributes.app_name || "",
              files: attributes.files || "",
              symbols: attributes.symbols || "",
              indexMs: attributes.index_ms || "",
              searchMs: attributes.search_ms || "",
              truncated: attributes.truncated || "",
            },
          }}
        >
          {content}
        </TriadExploreCode>
      );

    case "triad-add-integration":
      return (
        <TriadAddIntegration
          provider={
            attributes.provider === "neon" || attributes.provider === "supabase"
              ? attributes.provider
              : undefined
          }
          outcome={
            attributes.outcome === "pending" ||
            attributes.outcome === "skipped" ||
            attributes.outcome === "completed" ||
            attributes.outcome === "dismissed"
              ? attributes.outcome
              : undefined
          }
        >
          {content}
        </TriadAddIntegration>
      );

    case "triad-suggest-plugin":
      return (
        <TriadSuggestPlugin
          slug={attributes.slug || ""}
          name={attributes.name}
          reason={attributes.reason || ""}
          requestId={attributes["request-id"]}
          outcome={
            attributes.outcome === "pending" ||
            attributes.outcome === "connected" ||
            attributes.outcome === "declined" ||
            attributes.outcome === "never" ||
            attributes.outcome === "dismissed"
              ? attributes.outcome
              : undefined
          }
        />
      );

    case "triad-enable-nitro":
      return <TriadEnableNitro state={getState({ isStreaming, inProgress })} />;

    case "triad-edit":
      return (
        <TriadEdit
          node={{
            properties: {
              path: attributes.path || "",
              description: attributes.description || "",
              state: getState({ isStreaming, inProgress }),
            },
          }}
        >
          {content}
        </TriadEdit>
      );

    case "triad-search-replace":
      return (
        <TriadSearchReplace
          node={{
            properties: {
              path: attributes.path || "",
              description: attributes.description || "",
              state: getState({
                isStreaming,
                inProgress,
                explicitState: attributes.state,
              }),
            },
          }}
        >
          {content}
        </TriadSearchReplace>
      );

    case "triad-codebase-context":
      return (
        <TriadCodebaseContext
          node={{
            properties: {
              files: attributes.files || "",
              state: getState({ isStreaming, inProgress }),
            },
          }}
        >
          {content}
        </TriadCodebaseContext>
      );

    case "triad-mcp-tool-search":
      return (
        <TriadMcpToolSearch
          node={{
            properties: {
              query: attributes.query || "",
              server: attributes.server || "",
              state: getState({ isStreaming, inProgress }),
            },
          }}
        >
          {content}
        </TriadMcpToolSearch>
      );

    case "triad-mcp-tool-schema":
      return (
        <TriadMcpToolSchema
          node={{
            properties: {
              tools: attributes.tools || "",
              state: getState({ isStreaming, inProgress }),
            },
          }}
        >
          {content}
        </TriadMcpToolSchema>
      );
    case "triad-mcp-tool-call":
      return (
        <TriadMcpToolCall
          node={{
            properties: {
              serverName: attributes.server || "",
              toolName: attributes.tool || "",
              autoApprovedReason: attributes["auto-approved-reason"] || "",
            },
          }}
        >
          {content}
        </TriadMcpToolCall>
      );

    case "triad-mcp-tool-result":
      return (
        <TriadMcpToolResult
          node={{
            properties: {
              serverName: attributes.server || "",
              toolName: attributes.tool || "",
            },
          }}
        >
          {content}
        </TriadMcpToolResult>
      );

    case "triad-output":
      return (
        <TriadOutput
          type={attributes.type as "warning" | "error"}
          message={attributes.message}
        >
          {content}
        </TriadOutput>
      );

    case "triad-script":
      return (
        <TriadScript
          node={{
            properties: {
              description: attributes.description || "",
              truncated: attributes.truncated || "",
              executionMs: attributes["execution-ms"] || "",
              fullOutputPath: attributes["full-output-path"] || "",
            },
          }}
        >
          {content}
        </TriadScript>
      );

    case "triad-problem-report":
      return (
        <TriadProblemSummary summary={attributes.summary}>
          {content}
        </TriadProblemSummary>
      );

    case "triad-security-finding":
      return (
        <TriadSecurityFinding title={attributes.title} level={attributes.level}>
          {content}
        </TriadSecurityFinding>
      );

    case "triad-chat-summary":
      // Don't render anything for triad-chat-summary
      return null;

    case "triad-command":
      if (attributes.type) {
        const action = {
          id: attributes.type,
        } as SuggestedAction;
        return <>{mapActionToButton(action)}</>;
      }
      return null;

    case "triad-list-files":
      return (
        <TriadListFiles
          node={{
            properties: {
              directory: attributes.directory || "",
              recursive: attributes.recursive || "",
              include_ignored:
                attributes.include_ignored || attributes.include_hidden || "",
              state: getState({
                isStreaming,
                inProgress,
                explicitState: attributes.state,
              }),
              appName: attributes.app_name || "",
            },
          }}
        >
          {content}
        </TriadListFiles>
      );

    case "triad-database-schema":
      return (
        <TriadDatabaseSchema
          node={{
            properties: {
              state: getState({ isStreaming, inProgress }),
            },
          }}
        >
          {content}
        </TriadDatabaseSchema>
      );

    case "triad-db-table-schema":
    // Backward compat: old messages used provider-specific tags
    case "triad-supabase-table-schema":
    case "triad-neon-table-schema":
      return (
        <TriadDbTableSchema
          provider={
            tag === "triad-supabase-table-schema"
              ? "Supabase"
              : tag === "triad-neon-table-schema"
                ? "Neon"
                : (attributes.provider as string) || ""
          }
          node={{
            properties: {
              table: attributes.table || "",
              state: getState({ isStreaming, inProgress }),
            },
          }}
        >
          {content}
        </TriadDbTableSchema>
      );

    case "triad-supabase-project-info":
      return (
        <TriadSupabaseProjectInfo
          node={{
            properties: {
              state: getState({ isStreaming, inProgress }),
            },
          }}
        >
          {content}
        </TriadSupabaseProjectInfo>
      );

    case "triad-neon-project-info":
      return (
        <TriadNeonProjectInfo
          node={{
            properties: {
              state: getState({ isStreaming, inProgress }),
            },
          }}
        >
          {content}
        </TriadNeonProjectInfo>
      );

    case "triad-read-guide":
      return (
        <TriadReadGuide
          node={{
            properties: {
              name: attributes.name || "",
              state: getState({ isStreaming, inProgress }),
            },
          }}
        >
          {content}
        </TriadReadGuide>
      );

    case "triad-image-generation":
      return (
        <TriadImageGeneration
          node={{
            properties: {
              prompt: attributes.prompt || "",
              path: attributes.path || "",
              state: getState({ isStreaming, inProgress }),
            },
          }}
        >
          {content}
        </TriadImageGeneration>
      );

    case "triad-claude-tool":
      return <ClaudeCodeToolCard content={content} />;

    case "triad-status":
      return (
        <TriadStatus
          node={{
            properties: {
              title: attributes.title || "Processing...",
              state: getState({
                isStreaming,
                inProgress,
                explicitState: attributes.state,
              }),
            },
          }}
        >
          {content}
        </TriadStatus>
      );

    case "triad-compaction":
      return (
        <TriadCompaction
          node={{
            properties: {
              title: attributes.title || "Compacting conversation",
              state: getState({ isStreaming, inProgress }),
            },
          }}
        >
          {content}
        </TriadCompaction>
      );

    case "triad-write-plan":
      return (
        <TriadWritePlan
          node={{
            properties: {
              title: attributes.title || "Implementation Plan",
              summary: attributes.summary,
              complete: attributes.complete,
              state: getState({ isStreaming, inProgress }),
            },
          }}
        >
          {content}
        </TriadWritePlan>
      );

    case "triad-exit-plan":
      return (
        <TriadExitPlan
          node={{
            properties: {
              notes: attributes.notes,
            },
          }}
        />
      );

    case "triad-questionnaire":
      return <TriadQuestionnaire>{content}</TriadQuestionnaire>;

    case "triad-step-limit":
      return (
        <TriadStepLimit
          node={{
            properties: {
              steps: attributes.steps,
              limit: attributes.limit,
              state: getState({ isStreaming, inProgress }),
            },
          }}
        >
          {content}
        </TriadStepLimit>
      );

    case "triad-app-blueprint":
      return (
        <TriadAppBlueprintCard
          node={{
            properties: {
              "app-name": attributes["app-name"] || "",
              template: attributes.template || "react",
              theme: attributes.theme || "default",
              "design-direction": attributes["design-direction"] || "",
              "primary-color": attributes["primary-color"] || "",
              complete: attributes.complete,
              state: getState({ isStreaming, inProgress }),
            },
          }}
        />
      );

    case "triad-test-assertions":
      return (
        <TriadTestAssertionsCard
          node={{
            properties: {
              "proposal-id": attributes["proposal-id"] || "",
              "request-id": attributes["request-id"] || "",
              status: attributes.status || "proposed",
              "spec-path": attributes["spec-path"] || "",
              state: getState({ isStreaming, inProgress }),
            },
          }}
        >
          {content}
        </TriadTestAssertionsCard>
      );

    default:
      return null;
  }
}
