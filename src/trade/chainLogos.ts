import baseLogo from "../assets/chains/base.svg";
import ethereumLogo from "../assets/chains/ethereum.svg";
import robinhoodLogo from "../assets/robinhood.png";
import type { EvmKey } from "./chains";

export const CHAIN_LOGOS: Record<EvmKey, string> = { base: baseLogo, ethereum: ethereumLogo, robinhood: robinhoodLogo };
