import type React from "react";
import type { ReactNode } from "react";
import { Trash2 } from "lucide-react";
import {
  TriadCard,
  TriadCardHeader,
  TriadBadge,
  TriadFilePath,
  TriadDescription,
} from "./TriadCardPrimitives";
import { CustomTagState } from "./stateTypes";

interface TriadDeleteProps {
  children?: ReactNode;
  node?: any;
  path?: string;
}

export const TriadDelete: React.FC<TriadDeleteProps> = ({
  children,
  node,
  path: pathProp,
}) => {
  const path = pathProp || node?.properties?.path || "";
  const state = node?.properties?.state as CustomTagState;
  const fileName = path ? path.split("/").pop() : "";

  return (
    <TriadCard accentColor="red" state={state}>
      <TriadCardHeader icon={<Trash2 size={15} />} accentColor="red">
        {fileName && (
          <span className="font-medium text-sm text-foreground truncate">
            {fileName}
          </span>
        )}
        <TriadBadge color="red">Delete</TriadBadge>
      </TriadCardHeader>
      <TriadFilePath path={path} />
      {children && <TriadDescription>{children}</TriadDescription>}
    </TriadCard>
  );
};
