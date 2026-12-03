/**
 * The app's themes, on the website.
 *
 * These are opaline's built-in palettes — the same ones the terminal loads with
 * `T` — flattened to the handful of roles this site actually paints with. They
 * are generated from `opaline/src/builtins/*.toml`; regenerate rather than hand
 * edit, so a palette can never drift from the one the app ships.
 */
export type Theme = {
  id: string;
  name: string;
  light: boolean;
  bg: string;
  card: string;
  muted: string;
  fg: string;
  dim: string;
  border: string;
  brand: string;
  accent: string;
  good: string;
  bad: string;
};

export const THEMES: Theme[] = [
  { id: "ayu-dark",            name: "Ayu Dark",                light: false, bg: "#0b0e14", card: "#0d1017", muted: "#161a24", fg: "#bfbdb6", dim: "#454b5c", border: "#1b1f29", brand: "#e6b450", accent: "#59c2ff", good: "#70bf56", bad: "#d95757" },
  { id: "ayu-light",           name: "Ayu Light",               light: true,  bg: "#ffffff", card: "#fcfcfc", muted: "#e8eaed", fg: "#5c6166", dim: "#abb0b6", border: "#e8eaed", brand: "#f29718", accent: "#399ee6", good: "#6cbf43", bad: "#e65050" },
  { id: "ayu-mirage",          name: "Ayu Mirage",              light: false, bg: "#171b24", card: "#1f2430", muted: "#1a1f29", fg: "#cccac2", dim: "#565e6e", border: "#282e3b", brand: "#ffcc66", accent: "#73d0ff", good: "#87d96c", bad: "#ff6666" },
  { id: "catppuccin-frappe",   name: "Catppuccin Frappé",       light: false, bg: "#232634", card: "#303446", muted: "#414559", fg: "#c6d0f5", dim: "#a5adce", border: "#626880", brand: "#ca9ee6", accent: "#85c1dc", good: "#a6d189", bad: "#e78284" },
  { id: "catppuccin-latte",    name: "Catppuccin Latte",        light: true,  bg: "#eff1f5", card: "#e6e9ef", muted: "#ccd0da", fg: "#4c4f69", dim: "#6c6f85", border: "#acb0be", brand: "#8839ef", accent: "#209fb5", good: "#40a02b", bad: "#d20f39" },
  { id: "catppuccin-macchiato", name: "Catppuccin Macchiato",    light: false, bg: "#181926", card: "#24273a", muted: "#363a4f", fg: "#cad3f5", dim: "#a5adcb", border: "#5b6078", brand: "#c6a0f6", accent: "#7dc4e4", good: "#a6da95", bad: "#ed8796" },
  { id: "catppuccin-mocha",    name: "Catppuccin Mocha",        light: false, bg: "#11111b", card: "#1e1e2e", muted: "#313244", fg: "#cdd6f4", dim: "#a6adc8", border: "#585b70", brand: "#cba6f7", accent: "#74c7ec", good: "#a6e3a1", bad: "#f38ba8" },
  { id: "dracula",             name: "Dracula",                 light: false, bg: "#1e1f29", card: "#282a36", muted: "#44475a", fg: "#f8f8f2", dim: "#7c7f8f", border: "#6272a4", brand: "#bd93f9", accent: "#8be9fd", good: "#50fa7b", bad: "#ff5555" },
  { id: "everforest-dark",     name: "Everforest Dark",         light: false, bg: "#232A2E", card: "#2D353B", muted: "#343F44", fg: "#D3C6AA", dim: "#859289", border: "#4F585E", brand: "#A7C080", accent: "#7FBBB3", good: "#A7C080", bad: "#E67E80" },
  { id: "everforest-light",    name: "Everforest Light",        light: true,  bg: "#FDF6E3", card: "#F4F0D9", muted: "#EFEBD4", fg: "#5C6A72", dim: "#758573", border: "#758573", brand: "#6B7D00", accent: "#2F80AE", good: "#6B7D00", bad: "#D14545" },
  { id: "flexoki-dark",        name: "Flexoki Dark",            light: false, bg: "#100f0f", card: "#1c1b1a", muted: "#282726", fg: "#cecdc3", dim: "#878580", border: "#575653", brand: "#da702c", accent: "#4385be", good: "#879a39", bad: "#d14d41" },
  { id: "flexoki-light",       name: "Flexoki Light",           light: true,  bg: "#fffcf0", card: "#fffcf0", muted: "#f2f0e5", fg: "#100f0f", dim: "#6f6e69", border: "#cecdc3", brand: "#bc5215", accent: "#205ea6", good: "#66800b", bad: "#af3029" },
  { id: "github-dark-dimmed",  name: "GitHub Dark Dimmed",      light: false, bg: "#1c2128", card: "#22272e", muted: "#2d333b", fg: "#adbac7", dim: "#636e7b", border: "#373e47", brand: "#539bf5", accent: "#dcbdfb", good: "#57ab5a", bad: "#e5534b" },
  { id: "github-light",        name: "GitHub Light",            light: true,  bg: "#ffffff", card: "#ffffff", muted: "#f6f8fa", fg: "#1f2328", dim: "#6e7781", border: "#d0d7de", brand: "#0969da", accent: "#8250df", good: "#1a7f37", bad: "#cf222e" },
  { id: "gruvbox-dark",        name: "Gruvbox Dark",            light: false, bg: "#1d2021", card: "#282828", muted: "#3c3836", fg: "#ebdbb2", dim: "#bdae93", border: "#7c6f64", brand: "#fe8019", accent: "#8ec07c", good: "#b8bb26", bad: "#fb4934" },
  { id: "gruvbox-light",       name: "Gruvbox Light",           light: true,  bg: "#f9f5d7", card: "#fbf1c7", muted: "#ebdbb2", fg: "#3c3836", dim: "#665c54", border: "#a89984", brand: "#d65d0e", accent: "#689d6a", good: "#98971a", bad: "#cc241d" },
  { id: "kanagawa-dragon",     name: "Kanagawa Dragon",         light: false, bg: "#181616", card: "#12120f", muted: "#282727", fg: "#c5c9c5", dim: "#737c73", border: "#625e5a", brand: "#8992a7", accent: "#8ba4b0", good: "#87a987", bad: "#FF5D62" },
  { id: "kanagawa-lotus",      name: "Kanagawa Lotus",          light: true,  bg: "#f2ecbc", card: "#dcd5ac", muted: "#e7dba0", fg: "#545464", dim: "#8a8980", border: "#8a8980", brand: "#624c83", accent: "#4d699b", good: "#6f894e", bad: "#d7474b" },
  { id: "kanagawa-wave",       name: "Kanagawa Wave",           light: false, bg: "#1F1F28", card: "#181820", muted: "#2A2A37", fg: "#DCD7BA", dim: "#727169", border: "#54546D", brand: "#957FB8", accent: "#7E9CD8", good: "#98BB6C", bad: "#FF5D62" },
  { id: "light-owl",           name: "Light Owl",               light: true,  bg: "#fbfbfb", card: "#fbfbfb", muted: "#f0f0f0", fg: "#403f53", dim: "#989fb1", border: "#e8eaed", brand: "#994cc3", accent: "#4876d6", good: "#2aa298", bad: "#e64d49" },
  { id: "monokai-pro",         name: "Monokai Pro",             light: false, bg: "#19181a", card: "#2d2a2e", muted: "#403e41", fg: "#fcfcfa", dim: "#939293", border: "#5b595c", brand: "#ff6188", accent: "#78dce8", good: "#a9dc76", bad: "#ff6188" },
  { id: "night-owl",           name: "Night Owl",               light: false, bg: "#010e1a", card: "#011627", muted: "#0e293f", fg: "#d6deeb", dim: "#7fdbca", border: "#1d3b53", brand: "#c792ea", accent: "#82aaff", good: "#addb67", bad: "#ef5350" },
  { id: "nord",                name: "Nord",                    light: false, bg: "#242933", card: "#2e3440", muted: "#3b4252", fg: "#eceff4", dim: "#d8dee9", border: "#4c566a", brand: "#88c0d0", accent: "#81a1c1", good: "#a3be8c", bad: "#bf616a" },
  { id: "one-dark",            name: "One Dark",                light: false, bg: "#21252b", card: "#282c34", muted: "#2c323c", fg: "#abb2bf", dim: "#5c6370", border: "#4b5363", brand: "#61afef", accent: "#56b6c2", good: "#98c379", bad: "#e06c75" },
  { id: "one-light",           name: "One Light",               light: true,  bg: "#fafafa", card: "#f0f0f0", muted: "#e6e6e6", fg: "#383a42", dim: "#818387", border: "#c9c9c9", brand: "#4078f2", accent: "#0184bc", good: "#50a14f", bad: "#e45649" },
  { id: "palenight",           name: "Palenight",               light: false, bg: "#1b1e2b", card: "#292d3e", muted: "#414863", fg: "#a6accd", dim: "#676e95", border: "#364367", brand: "#c792ea", accent: "#82aaff", good: "#c3e88d", bad: "#f07178" },
  { id: "rose-pine",           name: "Rose Pine",               light: false, bg: "#191724", card: "#1f1d2e", muted: "#21202e", fg: "#e0def4", dim: "#6e6a86", border: "#524f67", brand: "#c4a7e7", accent: "#9ccfd8", good: "#9ccfd8", bad: "#eb6f92" },
  { id: "rose-pine-dawn",      name: "Rose Pine Dawn",          light: true,  bg: "#faf4ed", card: "#fffaf3", muted: "#f4ede8", fg: "#575279", dim: "#9893a5", border: "#9893a5", brand: "#907aa9", accent: "#56949f", good: "#56949f", bad: "#b4637a" },
  { id: "rose-pine-moon",      name: "Rose Pine Moon",          light: false, bg: "#232136", card: "#2a273f", muted: "#2a283e", fg: "#e0def4", dim: "#6e6a86", border: "#56526e", brand: "#c4a7e7", accent: "#9ccfd8", good: "#9ccfd8", bad: "#eb6f92" },
  { id: "silkcircuit-dawn",    name: "SilkCircuit Dawn",        light: true,  bg: "#faf8ff", card: "#f1ecff", muted: "#e1daf7", fg: "#2b2540", dim: "#5a4d78", border: "#8b6ab8", brand: "#7e2bd5", accent: "#007f8e", good: "#1f8752", bad: "#c1272d" },
  { id: "silkcircuit-glow",    name: "SilkCircuit Glow",        light: false, bg: "#0a0816", card: "#0e0c18", muted: "#1a0033", fg: "#ffffff", dim: "#aa99cc", border: "#aa99cc", brand: "#ff00ff", accent: "#00ffff", good: "#00ff00", bad: "#ff0066" },
  { id: "silkcircuit-neon",    name: "SilkCircuit Neon",        light: false, bg: "#121218", card: "#181820", muted: "#37324b", fg: "#f8f8f2", dim: "#82879f", border: "#82879f", brand: "#e135ff", accent: "#80ffea", good: "#50fa7b", bad: "#ff6363" },
  { id: "silkcircuit-soft",    name: "SilkCircuit Soft",        light: false, bg: "#1a1626", card: "#201c2a", muted: "#44475a", fg: "#f8f8f2", dim: "#9e96b2", border: "#9e96b2", brand: "#e892ff", accent: "#99ffee", good: "#66ff99", bad: "#ff6677" },
  { id: "silkcircuit-vibrant", name: "SilkCircuit Vibrant",     light: false, bg: "#0f0c1a", card: "#140f22", muted: "#3a2e5a", fg: "#f8f8f2", dim: "#9e8eb8", border: "#9e8eb8", brand: "#ff00ff", accent: "#00ffcc", good: "#00ff66", bad: "#ff3366" },
  { id: "solarized-dark",      name: "Solarized Dark",          light: false, bg: "#002b36", card: "#073642", muted: "#073642", fg: "#839496", dim: "#586e75", border: "#657b83", brand: "#268bd2", accent: "#2aa198", good: "#859900", bad: "#dc322f" },
  { id: "solarized-light",     name: "Solarized Light",         light: true,  bg: "#fdf6e3", card: "#eee8d5", muted: "#eee8d5", fg: "#657b83", dim: "#839496", border: "#93a1a1", brand: "#268bd2", accent: "#2aa198", good: "#859900", bad: "#dc322f" },
  { id: "tokyo-night",         name: "Tokyo Night",             light: false, bg: "#16161e", card: "#1a1b26", muted: "#292e42", fg: "#c0caf5", dim: "#565f89", border: "#414868", brand: "#bb9af7", accent: "#7aa2f7", good: "#9ece6a", bad: "#f7768e" },
  { id: "tokyo-night-moon",    name: "Tokyo Night Moon",        light: false, bg: "#1e2030", card: "#222436", muted: "#2f334d", fg: "#c8d3f5", dim: "#636da6", border: "#444a73", brand: "#c099ff", accent: "#82aaff", good: "#c3e88d", bad: "#ff757f" },
  { id: "tokyo-night-storm",   name: "Tokyo Night Storm",       light: false, bg: "#1f2335", card: "#24283b", muted: "#292e42", fg: "#c0caf5", dim: "#565f89", border: "#565f89", brand: "#bb9af7", accent: "#7aa2f7", good: "#9ece6a", bad: "#f7768e" },
];

export const DEFAULT_THEME = "silkcircuit-neon";

const KEY = "trenches-theme";

/**
 * Paint a theme onto the document.
 *
 * Written as inline custom properties on `<html>`, which outranks both `:root`
 * and `.dark` without a specificity war — the stylesheet keeps defining the
 * default, and a chosen theme simply covers it. The `dark` class still tracks
 * the palette's own variant, because a handful of `dark:` utilities key off it.
 */
export function applyTheme(t: Theme) {
  const s = document.documentElement.style;
  const set = (k: string, v: string) => s.setProperty(k, v);

  set("--background", t.bg);
  set("--foreground", t.fg);
  set("--card", t.card);
  set("--card-foreground", t.fg);
  set("--popover", t.card);
  set("--popover-foreground", t.fg);
  set("--muted", t.muted);
  set("--muted-foreground", t.dim);
  set("--brand", t.brand);
  set("--good", t.good);
  set("--bad", t.bad);
  set("--ring", t.brand);
  // The terminal draws borders in a colour meant to be READ at a glance; on a
  // web page at rest that same value is a shout. Pulled most of the way back
  // toward the background, it keeps the palette's hue and stops competing.
  set("--border", `color-mix(in srgb, ${t.border} 55%, ${t.bg})`);
  set("--input", `color-mix(in srgb, ${t.border} 70%, ${t.bg})`);

  document.documentElement.classList.toggle("dark", !t.light);
}

/**
 * Drop back to the stylesheet's own light/dark pair.
 *
 * The two controls would otherwise fight: the footer's light/dark switch flips
 * a class the stylesheet keys off, while a chosen palette is written inline and
 * outranks it — you would get one theme's class and another's colours. Choosing
 * from the switch means choosing the default look, so the palette is removed
 * rather than layered under it.
 */
export function clearTheme() {
  const s = document.documentElement.style;
  for (const k of [
    "--background", "--foreground", "--card", "--card-foreground", "--popover",
    "--popover-foreground", "--muted", "--muted-foreground", "--brand", "--good",
    "--bad", "--ring", "--border", "--input",
  ]) {
    s.removeProperty(k);
  }
  try {
    localStorage.removeItem(KEY);
  } catch {}
}

export function byId(id: string | null | undefined): Theme | undefined {
  return THEMES.find((t) => t.id === id);
}

export function saveTheme(id: string) {
  try {
    localStorage.setItem(KEY, id);
  } catch {}
}

export function savedThemeId(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

/**
 * Apply whatever was chosen last, on any page of the site.
 *
 * A theme picked on /themes has to survive the walk back to the landing page,
 * so every entry point calls this. No saved choice means the stylesheet's own
 * light/dark handling is left completely alone.
 */
export function restoreTheme() {
  const t = byId(savedThemeId());
  if (t) return applyTheme(t);
  let mode: string | null = null;
  try {
    mode = localStorage.getItem("theme");
  } catch {}
  const dark = mode === "dark" || (mode !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
}
