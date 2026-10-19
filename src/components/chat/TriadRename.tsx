import type React from "react";
import type { ReactNode } from "react";
import { FileEdit } from "lucide-react";
import {
  TriadCard,
  TriadCardHeader,
  TriadBadge,
  TriadFilePath,
  TriadDescription,
} from "./TriadCardPrimitives";
import { CustomTagState } from "./stateTypes";

interface TriadRenameProps {
  children?: ReactNode;
  node?: any;
  from?: string;
  to?: string;
}

export const TriadRename: React.FC<TriadRenameProps> = ({
  children,
  node,
  from: fromProp,
  to: toProp,
}) => {
  const from = fromProp || node?.properties?.from || "";
  const to = toProp || node?.properties?.to || "";
  const state = node?.properties?.state as CustomTagState;

  const fromFileName = from ? from.split("/").pop() : "";
  const toFileName = to ? to.split("/").pop() : "";

  const displayTitle =
    fromFileName && toFileName
      ? `${fromFileName} → ${toFileName}`
      : fromFileName || toFileName || "";

  return (
    <TriadCard accentColor="amber" state={state}>
      <TriadCardHeader icon={<FileEdit size={15} />} accentColor="amber">
        {displayTitle && (
          <span className="font-medium text-sm text-foreground truncate">
            {displayTitle}
          </span>
        )}
        <TriadBadge color="amber">Rename</TriadBadge>
      </TriadCardHeader>
      {from && <TriadFilePath path={`From: ${from}`} />}
      {to && <TriadFilePath path={`To: ${to}`} />}
      {children && <TriadDescription>{children}</TriadDescription>}
    </TriadCard>
  );
};
