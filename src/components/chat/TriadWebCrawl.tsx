import type React from "react";
import type { ReactNode } from "react";
import { ScanQrCode } from "lucide-react";
import { TriadCard, TriadCardHeader, TriadBadge } from "./TriadCardPrimitives";

interface TriadWebCrawlProps {
  children?: ReactNode;
  node?: any;
}

export const TriadWebCrawl: React.FC<TriadWebCrawlProps> = ({
  children,
  node: _node,
}) => {
  return (
    <TriadCard accentColor="blue">
      <TriadCardHeader icon={<ScanQrCode size={15} />} accentColor="blue">
        <TriadBadge color="blue">Web Crawl</TriadBadge>
      </TriadCardHeader>
      {children && (
        <div className="px-3 pb-2 text-sm italic text-muted-foreground">
          {children}
        </div>
      )}
    </TriadCard>
  );
};
