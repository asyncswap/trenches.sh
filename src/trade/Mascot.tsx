import { AGENT_LOGOS } from "./agentLogos";
import { AgentLogo } from "./TradeCard";

export const Mascot = ({ app, className = "" }: { app: string | null; className?: string }) =>
  app === "Claude Code" ? (
    <svg viewBox="0 0 16 10" role="img" aria-label="Claude Code" fill="#d97757" shapeRendering="crispEdges" className={className}>
      <path fillRule="evenodd" d="M2 0h12v4h2v2h-2v2H2V6H0V4h2zM4 2v2h1V2zM11 2v2h1V2zM3 8h1v2H3zM5 8h1v2H5zM10 8h1v2h-1zM12 8h1v2h-1z" />
    </svg>
  ) : app && AGENT_LOGOS[app] ? (
    <AgentLogo app={app} className={className} />
  ) : null;
