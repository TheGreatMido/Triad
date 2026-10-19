import type React from "react";
import type { ReactNode } from "react";
import { useState } from "react";
import { Zap } from "lucide-react";
import { CodeHighlight } from "./CodeHighlight";
import { CustomTagState } from "./stateTypes";
import {
  TriadCard,
  TriadCardHeader,
  TriadBadge,
  TriadExpandIcon,
  TriadStateIndicator,
  TriadDescription,
  TriadCardContent,
} from "./TriadCardPrimitives";

interface TriadEditProps {
  children?: ReactNode;
  node?: any;
  path?: string;
  description?: string;
}

export const TriadEdit: React.FC<TriadEditProps> = ({
  children,
  node,
  path: pathProp,
  description: descriptionProp,
}) => {
  const [isContentVisible, setIsContentVisible] = useState(false);

  const path = pathProp || node?.properties?.path || "";
  const description = descriptionProp || node?.properties?.description || "";
  const state = node?.properties?.state as CustomTagState;
  const inProgress = state === "pending";
  const aborted = state === "aborted";

  const fileName = path ? path.split("/").pop() : "";

  return (
    <TriadCard
      state={state}
      accentColor="sky"
      onClick={() => setIsContentVisible(!isContentVisible)}
      isExpanded={isContentVisible}
    >
      <TriadCardHeader icon={<Zap size={15} />} accentColor="sky">
        <div className="min-w-0 truncate">
          {fileName && (
            <span className="font-medium text-sm text-foreground truncate block">
              {fileName}
            </span>
          )}
          {path && (
            <span className="text-[11px] text-muted-foreground truncate block">
              {path}
            </span>
          )}
        </div>
        {inProgress && (
          <TriadStateIndicator state="pending" pendingLabel="Editing..." />
        )}
        {aborted && (
          <TriadStateIndicator state="aborted" abortedLabel="Did not finish" />
        )}
        <div className="ml-auto flex items-center gap-1">
          <TriadBadge color="sky">Turbo Edit</TriadBadge>
          <TriadExpandIcon isExpanded={isContentVisible} />
        </div>
      </TriadCardHeader>
      {description && (
        <TriadDescription>
          <span className={!isContentVisible ? "line-clamp-2" : undefined}>
            <span className="font-medium">Summary: </span>
            {description}
          </span>
        </TriadDescription>
      )}
      <TriadCardContent isExpanded={isContentVisible}>
        <div
          className="text-xs cursor-text"
          onClick={(e) => e.stopPropagation()}
        >
          <CodeHighlight className="language-typescript">
            {children}
          </CodeHighlight>
        </div>
      </TriadCardContent>
    </TriadCard>
  );
};
