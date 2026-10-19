import type React from "react";
import type { ReactNode } from "react";
import { Copy } from "lucide-react";
import {
  TriadCard,
  TriadCardHeader,
  TriadBadge,
  TriadFilePath,
  TriadDescription,
  TriadStateIndicator,
} from "./TriadCardPrimitives";
import { CustomTagState } from "./stateTypes";

interface TriadCopyProps {
  children?: ReactNode;
  node?: any;
}

export const TriadCopy: React.FC<TriadCopyProps> = ({ children, node }) => {
  const from = node?.properties?.from || "";
  const to = node?.properties?.to || "";
  const description = node?.properties?.description || "";
  const state = node?.properties?.state as CustomTagState;

  const toFileName = to ? to.split("/").pop() : "";
  // Hide the "From" line for temp attachment paths (absolute paths) since they
  // show cryptic hash filenames that mean nothing to the user.
  const isTempAttachment =
    /^(\/|[A-Za-z]:\\)/.test(from) || from.includes(".triad/media/");

  return (
    <TriadCard accentColor="teal" state={state}>
      <TriadCardHeader icon={<Copy size={15} />} accentColor="teal">
        {toFileName && (
          <span className="font-medium text-sm text-foreground truncate">
            {toFileName}
          </span>
        )}
        <TriadBadge color="teal">Copy</TriadBadge>
        <span className="ml-auto">
          {state === "pending" && (
            <TriadStateIndicator state="pending" pendingLabel="Copying..." />
          )}
          {state === "aborted" && (
            <TriadStateIndicator
              state="aborted"
              abortedLabel="Did not finish"
            />
          )}
          {state === "finished" && (
            <TriadStateIndicator state="finished" finishedLabel="Copied" />
          )}
        </span>
      </TriadCardHeader>
      {from && !isTempAttachment && <TriadFilePath path={`From: ${from}`} />}
      {to && <TriadFilePath path={`To: ${to}`} />}
      {description && <TriadDescription>{description}</TriadDescription>}
      {children && <TriadDescription>{children}</TriadDescription>}
    </TriadCard>
  );
};
