export type Shortcut = { key: string; does: string };

export const SHORTCUTS: { name: string; keys: Shortcut[] }[] = [
  {
    name: "Trade",
    keys: [
      { key: "b", does: "buy" },
      { key: "s", does: "sell part" },
      { key: "x", does: "sell everything" },
      { key: "[ ]", does: "smaller / bigger buy" },
      { key: "( )", does: "smaller / bigger sell" },
      { key: "W", does: "connect or disconnect the wallet" },
      { key: "M", does: "move funds to another wallet" },
    ],
  },
  {
    name: "Find",
    keys: [
      { key: "f", does: "find a coin" },
      { key: "k", does: "top pools" },
      { key: "n", does: "new pools" },
      { key: "↑ ↓", does: "move in a list" },
      { key: "Tab", does: "next list" },
      { key: "Enter", does: "open" },
    ],
  },
  {
    name: "Tabs",
    keys: [
      { key: "a", does: "agents" },
      { key: "t", does: "trades" },
      { key: "c", does: "chart" },
      { key: "o", does: "your orders" },
      { key: "l", does: "logs" },
    ],
  },
  {
    name: "Agents tab",
    keys: [
      { key: "+", does: "connect an agent" },
      { key: "e", does: "choose how it trades" },
      { key: "m", does: "copy the message" },
      { key: "i", does: "keep it running" },
      { key: "r", does: "review a waiting trade" },
      { key: "v", does: "prove a wallet is yours" },
    ],
  },
  {
    name: "Screens",
    keys: [
      { key: "A", does: "agents" },
      { key: "L", does: "PnL calendar" },
      { key: "B", does: "leaderboard" },
      { key: "D", does: "docs" },
      { key: "S", does: "settings" },
      { key: "T", does: "theme" },
      { key: "?", does: "shortcuts" },
      { key: "Esc", does: "back" },
    ],
  },
];

export const shortcutRows = SHORTCUTS.flatMap(s => s.keys.map(k => [k.key, k.does]));

export const shortcutsPage = () =>
  `# SHORTCUTS\n\n${SHORTCUTS.map(s => `## ${s.name}\n\n\`\`\`\n${s.keys.map(k => `${k.key.padEnd(8)}${k.does}`).join("\n")}\n\`\`\``).join("\n\n")}\n`;
