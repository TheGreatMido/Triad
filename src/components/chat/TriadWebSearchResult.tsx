import React, { useEffect, useState } from "react";
import { Globe } from "lucide-react";
import { VanillaMarkdownParser } from "./TriadMarkdownParser";
import { CustomTagState } from "./stateTypes";
import {
  TriadCard,
  TriadCardHeader,
  TriadBadge,
  TriadExpandIcon,
  TriadStateIndicator,
  TriadCardContent,
} from "./TriadCardPrimitives";

interface TriadWebSearchResultProps {
  node?: any;
  children?: React.ReactNode;
}

export const TriadWebSearchResult: React.FC<TriadWebSearchResultProps> = ({
  children,
  node,
}) => {
  const state = node?.properties?.state as CustomTagState;
  const inProgress = state === "pending";
  const [isExpanded, setIsExpanded] = useState(inProgress);

  useEffect(() => {
    if (!inProgress && isExpanded) {
      setIsExpanded(false);
    }
  }, [inProgress]);

  return (
    <TriadCard
      state={state}
      accentColor="blue"
      onClick={() => setIsExpanded(!isExpanded)}
      isExpanded={isExpanded}
    >
      <TriadCardHeader icon={<Globe size={15} />} accentColor="blue">
        <TriadBadge color="blue">Web Search Result</TriadBadge>
        {inProgress && (
          <TriadStateIndicator state="pending" pendingLabel="Loading..." />
        )}
        <div className="ml-auto">
          <TriadExpandIcon isExpanded={isExpanded} />
        </div>
      </TriadCardHeader>
      <TriadCardContent isExpanded={isExpanded}>
        <div className="text-sm text-muted-foreground">
          {typeof children === "string" ? (
            <VanillaMarkdownParser content={children} />
          ) : (
            children
          )}
        </div>
      </TriadCardContent>
    </TriadCard>
  );
};
