// Read-only compatibility for persisted cards produced by prototype commit
// 171069cc4 (native-tool backend), before 868819db7 migrated to shared Triad cards.
// No current execution path produces this tag.
import { claudeToolCardSchema } from "@/shared/claude_tool_cards";
import { TriadRead } from "./TriadRead";
import { TriadListFiles } from "./TriadListFiles";
import { TriadWrite } from "./TriadWrite";
import { TriadSearchReplace } from "./TriadSearchReplace";
import { TriadLogs } from "./TriadLogs";
import { TriadAddDependency } from "./TriadAddDependency";
import { TriadStatus } from "./TriadStatus";

// This tag contains escaped JSON display data. Never send its fields through
// the markdown/action parser, even if file contents contain Triad tags.
export function ClaudeCodeToolCard({ content }: { content: string }) {
  let value: unknown;
  try {
    value = JSON.parse(content);
  } catch {
    return null;
  }
  const parsed = claudeToolCardSchema.safeParse(value);
  if (!parsed.success) return null;
  const card = parsed.data;
  const node = { properties: { ...card, description: card.summary } };
  switch (card.kind) {
    case "read":
      return (
        <TriadRead node={node}>
          {card.state === "error" ? card.summary : undefined}
        </TriadRead>
      );
    case "list":
      return (
        <TriadListFiles
          node={{ properties: { ...card, directory: card.path } }}
        >
          {card.body}
        </TriadListFiles>
      );
    case "write":
      return (
        <TriadWrite node={node} allowEdit={false}>
          {card.body}
        </TriadWrite>
      );
    case "edit":
      return (
        <TriadSearchReplace
          node={node}
          blocks={card.blocks?.filter(
            (b) => b.searchContent || b.replaceContent,
          )}
        />
      );
    case "logs":
      return <TriadLogs node={node}>{card.body}</TriadLogs>;
    case "packages":
      return (
        <TriadAddDependency node={node} execution>
          {card.body}
        </TriadAddDependency>
      );
    case "status":
      return (
        <TriadStatus node={node}>
          {[card.summary, card.body].filter(Boolean).join("\n")}
        </TriadStatus>
      );
  }
}
