import React, { useState } from "react";
import { CustomTagState } from "./stateTypes";
import { FolderOpen } from "lucide-react";
import {
  TriadCard,
  TriadCardHeader,
  TriadBadge,
  TriadExpandIcon,
  TriadStateIndicator,
  TriadCardContent,
} from "./TriadCardPrimitives";

interface TriadListFilesProps {
  node: {
    properties: {
      directory?: string;
      summary?: string;
      count?: string;
      recursive?: string;
      include_ignored?: string;
      state?: CustomTagState;
      appName?: string;
    };
  };
  children: React.ReactNode;
}

export function TriadListFiles({ node, children }: TriadListFilesProps) {
  const { directory, recursive, include_ignored, state, appName } =
    node.properties;
  const isRecursive = recursive === "true";
  const isIncludeIgnored = include_ignored === "true";
  const content = typeof children === "string" ? children : "";
  const [isExpanded, setIsExpanded] = useState(false);

  const title = directory ? directory : "List Files";

  const hasDetails = typeof children === "string" && children.trim().length > 0;

  return (
    <TriadCard
      state={state}
      accentColor="slate"
      isExpanded={hasDetails && isExpanded}
      onClick={hasDetails ? () => setIsExpanded(!isExpanded) : undefined}
      data-testid="triad-list-files"
    >
      <TriadCardHeader icon={<FolderOpen size={15} />} accentColor="slate">
        <span className="font-medium text-sm text-foreground truncate">
          {title}
        </span>
        {appName && <TriadBadge color="sky">{appName}</TriadBadge>}
        {isRecursive && <TriadBadge color="slate">recursive</TriadBadge>}
        {isIncludeIgnored && (
          <TriadBadge color="slate">include ignored</TriadBadge>
        )}
        {state && state !== "finished" && (
          <TriadStateIndicator
            state={state}
            pendingLabel="Listing..."
            errorLabel="Failed"
            abortedLabel="Did not finish"
          />
        )}
        {node.properties.count !== undefined && (
          <span className="text-xs text-muted-foreground">
            {node.properties.count} paths
          </span>
        )}
        <div className="ml-auto">
          {hasDetails && <TriadExpandIcon isExpanded={isExpanded} />}
        </div>
      </TriadCardHeader>
      {node.properties.summary && (
        <div className="px-3 pb-2 text-xs text-muted-foreground break-words">
          {node.properties.summary}
        </div>
      )}
      <TriadCardContent isExpanded={hasDetails && isExpanded}>
        {content && (
          <div className="p-3 text-xs font-mono whitespace-pre-wrap max-h-60 overflow-y-auto bg-muted/20 rounded-lg">
            {content}
          </div>
        )}
      </TriadCardContent>
    </TriadCard>
  );
}
