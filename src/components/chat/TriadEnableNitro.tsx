import React from "react";
import { Server } from "lucide-react";
import {
  TriadCard,
  TriadCardHeader,
  TriadBadge,
  TriadStateIndicator,
} from "./TriadCardPrimitives";
import { CustomTagState } from "./stateTypes";

interface TriadEnableNitroProps {
  state?: CustomTagState;
}

export const TriadEnableNitro: React.FC<TriadEnableNitroProps> = ({
  state,
}) => {
  const isPending = state === "pending";
  const isAborted = state === "aborted";
  const headline = isPending
    ? "Adding Nitro server layer"
    : isAborted
      ? "Nitro server layer setup aborted"
      : "Added Nitro server layer";
  return (
    <TriadCard accentColor="emerald" state={state}>
      <TriadCardHeader icon={<Server size={15} />} accentColor="emerald">
        <TriadBadge color="emerald">Server layer</TriadBadge>
        <span className="text-sm font-medium text-foreground">{headline}</span>
        {state && (
          <TriadStateIndicator state={state} abortedLabel="Did not finish" />
        )}
      </TriadCardHeader>
      {!isPending && !isAborted && (
        <div className="px-3 pb-3">
          <p className="text-xs text-muted-foreground leading-snug">
            API routes can now live under{" "}
            <code className="font-mono text-[11px] px-1 py-0.5 rounded bg-muted">
              server/routes/api/
            </code>
          </p>
        </div>
      )}
    </TriadCard>
  );
};
