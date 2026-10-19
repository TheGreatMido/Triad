import type React from "react";
import type { ReactNode } from "react";
import { useState } from "react";
import { FileText } from "lucide-react";
import { CodeHighlight } from "./CodeHighlight";
import { CustomTagState } from "./stateTypes";
import {
  TriadCard,
  TriadCardHeader,
  TriadBadge,
  TriadExpandIcon,
  TriadStateIndicator,
  TriadCardContent,
} from "./TriadCardPrimitives";

interface TriadLogsProps {
  children?: ReactNode;
  node?: any;
}

export const TriadLogs: React.FC<TriadLogsProps> = ({ children, node }) => {
  const [isContentVisible, setIsContentVisible] = useState(false);

  const state = node?.properties?.state as CustomTagState;
  const inProgress = state === "pending";
  const aborted = state === "aborted";

  const logCount = node?.properties?.count || "";
  const hasResults = !!logCount;

  const logType = node?.properties?.type || "all";
  const logLevel = node?.properties?.level || "all";
  const filters: string[] = [];
  if (logType !== "all") filters.push(`type: ${logType}`);
  if (logLevel !== "all") filters.push(`level: ${logLevel}`);
  const filterDesc = filters.length > 0 ? ` (${filters.join(", ")})` : "";

  const displayText = `Reading ${hasResults ? `${logCount} ` : ""}logs${filterDesc}`;

  const hasDetails = typeof children === "string" && children.trim().length > 0;

  return (
    <TriadCard
      state={state}
      accentColor="slate"
      isExpanded={hasDetails && isContentVisible}
      onClick={
        hasDetails ? () => setIsContentVisible(!isContentVisible) : undefined
      }
    >
      <TriadCardHeader icon={<FileText size={15} />} accentColor="slate">
        <TriadBadge color="slate">LOGS</TriadBadge>
        <span className="font-medium text-sm text-foreground truncate">
          {displayText}
        </span>
        {inProgress && (
          <TriadStateIndicator state="pending" pendingLabel="Reading..." />
        )}
        {state === "error" && <TriadStateIndicator state="error" />}
        {aborted && (
          <TriadStateIndicator state="aborted" abortedLabel="Did not finish" />
        )}
        <div className="ml-auto">
          {hasDetails && <TriadExpandIcon isExpanded={isContentVisible} />}
        </div>
      </TriadCardHeader>
      <TriadCardContent isExpanded={hasDetails && isContentVisible}>
        <div className="text-xs">
          <CodeHighlight className="language-log">{children}</CodeHighlight>
        </div>
      </TriadCardContent>
    </TriadCard>
  );
};
