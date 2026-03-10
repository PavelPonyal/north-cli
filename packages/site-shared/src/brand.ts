export const northBrandCssVariables = {
  "--north-bg": "#f4f9ff",
  "--north-bg-alt": "#edf6ff",
  "--north-surface": "rgba(255, 255, 255, 0.82)",
  "--north-surface-strong": "#ffffff",
  "--north-surface-tint": "#eff7ff",
  "--north-border": "rgba(96, 149, 199, 0.18)",
  "--north-border-strong": "rgba(73, 132, 188, 0.34)",
  "--north-text": "#101a29",
  "--north-text-strong": "#07101d",
  "--north-text-muted": "#596b80",
  "--north-accent": "#1687d9",
  "--north-accent-strong": "#0d6db4",
  "--north-accent-soft": "#dff3ff",
  "--north-accent-ghost": "rgba(22, 135, 217, 0.09)",
  "--north-success": "#0c8d68",
  "--north-warning": "#cc8619",
  "--north-shadow-soft": "0 20px 60px rgba(79, 111, 148, 0.14)",
  "--north-shadow-strong": "0 32px 90px rgba(67, 96, 129, 0.18)",
  "--north-radius-card": "28px",
  "--north-radius-pill": "999px",
  "--north-grid-max": "1180px"
} as const;

export function renderBrandCssVariables() {
  return Object.entries(northBrandCssVariables)
    .map(([name, value]) => `${name}: ${value};`)
    .join("\n        ");
}
