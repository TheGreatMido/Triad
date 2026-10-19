import type { FC, ReactNode } from "react";
import { Globe } from "lucide-react";
import {
  TriadCard,
  TriadCardHeader,
  TriadBadge,
  TriadStateIndicator,
} from "./TriadCardPrimitives";
import { CustomTagState } from "./stateTypes";

interface TriadWebFetchProps {
  children?: ReactNode;
  node?: {
    properties: {
      state?: CustomTagState;
    };
  };
}

export const TriadWebFetch: FC<TriadWebFetchProps> = ({ children, node }) => {
  const state = node?.properties?.state as CustomTagState;

  return (
    <TriadCard state={state} accentColor="blue">
      <TriadCardHeader icon={<Globe size={15} />} accentColor="blue">
        <TriadBadge color="blue">Web Fetch</TriadBadge>
        {state && (
          <TriadStateIndicator
            state={state}
            pendingLabel="Fetching..."
            finishedLabel="Done"
            abortedLabel="Aborted"
          />
        )}
      </TriadCardHeader>
      {children && (
        <div className="px-3 pb-2 text-sm italic text-muted-foreground">
          {children}
        </div>
      )}
    </TriadCard>
  );
};
