import React from "react";
import { CustomTagState } from "./stateTypes";
import { TriadDbProjectInfo } from "./TriadDbProjectInfo";

interface TriadSupabaseProjectInfoProps {
  node: {
    properties: {
      state?: CustomTagState;
    };
  };
  children: React.ReactNode;
}

export function TriadSupabaseProjectInfo(props: TriadSupabaseProjectInfoProps) {
  return <TriadDbProjectInfo provider="Supabase" {...props} />;
}
