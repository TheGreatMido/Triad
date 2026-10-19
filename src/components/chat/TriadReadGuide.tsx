import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { CustomTagState } from "./stateTypes";
import { BookOpen } from "lucide-react";
import {
  TriadCard,
  TriadCardHeader,
  TriadBadge,
  TriadExpandIcon,
  TriadStateIndicator,
  TriadCardContent,
} from "./TriadCardPrimitives";

interface TriadReadGuideProps {
  node: {
    properties: {
      name?: string;
      state?: CustomTagState;
    };
  };
  children: React.ReactNode;
}

export function TriadReadGuide({ node, children }: TriadReadGuideProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const { t } = useTranslation("chat");
  const { name, state } = node.properties;
  const isLoading = state === "pending";
  const isAborted = state === "aborted";

  return (
    <TriadCard
      state={state}
      accentColor="indigo"
      isExpanded={isExpanded}
      onClick={() => setIsExpanded(!isExpanded)}
    >
      <TriadCardHeader icon={<BookOpen size={15} />} accentColor="indigo">
        <TriadBadge color="indigo">{t("guide")}</TriadBadge>
        {name && (
          <span className="text-sm text-foreground truncate">{name}</span>
        )}
        {isLoading && <TriadStateIndicator state="pending" />}
        {isAborted && <TriadStateIndicator state="aborted" />}
        <div className="ml-auto">
          <TriadExpandIcon isExpanded={isExpanded} />
        </div>
      </TriadCardHeader>
      <TriadCardContent isExpanded={isExpanded}>
        {children && (
          <div className="p-3 text-xs font-mono whitespace-pre-wrap max-h-80 overflow-y-auto bg-muted/20 rounded-lg">
            {children}
          </div>
        )}
      </TriadCardContent>
    </TriadCard>
  );
}
