import React from "react";
import { CustomTagState } from "./stateTypes";
import { Database } from "lucide-react";
import {
  TriadCard,
  TriadCardHeader,
  TriadBadge,
  TriadStateIndicator,
} from "./TriadCardPrimitives";

interface TriadDatabaseSchemaProps {
  node: {
    properties: {
      state?: CustomTagState;
    };
  };
  children: React.ReactNode;
}

export function TriadDatabaseSchema({
  node,
  children,
}: TriadDatabaseSchemaProps) {
  const { state } = node.properties;
  const isLoading = state === "pending";
  const content = typeof children === "string" ? children : "";

  return (
    <TriadCard state={state} accentColor="teal">
      <TriadCardHeader icon={<Database size={15} />} accentColor="teal">
        <TriadBadge color="teal">Database Schema</TriadBadge>
        {isLoading && <TriadStateIndicator state="pending" />}
      </TriadCardHeader>
      {content && (
        <div className="px-3 pb-3">
          <div className="p-3 text-xs font-mono whitespace-pre-wrap max-h-60 overflow-y-auto bg-muted/20 rounded-lg">
            {content}
          </div>
        </div>
      )}
    </TriadCard>
  );
}
