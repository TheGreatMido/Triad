import React from "react";
import { CustomTagState } from "./stateTypes";
import { TriadDbProjectInfo } from "./TriadDbProjectInfo";

interface TriadNeonProjectInfoProps {
  node: {
    properties: {
      state?: CustomTagState;
    };
  };
  children: React.ReactNode;
}

export function TriadNeonProjectInfo(props: TriadNeonProjectInfoProps) {
  return <TriadDbProjectInfo provider="Neon" {...props} />;
}
