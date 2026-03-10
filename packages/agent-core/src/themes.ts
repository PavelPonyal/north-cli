export interface ThemePalette {
  id: string;
  brand: string;
  accent: string;
  accentSoft: string;
  text: string;
  muted: string;
  border: string;
  success: string;
  warning: string;
  error: string;
  panelTitle: string;
  background: string;
  panelBg: string;
  panelAltBg: string;
  chromeBg: string;
  selectedFg: string;
}

function buildNorthFrostPalette(accent: string): ThemePalette {
  const accentMap: Record<
    string,
    {
      accent: string;
      accentSoft: string;
      border: string;
      panelBg: string;
      panelAltBg: string;
      chromeBg: string;
    }
  > = {
    ice: {
      accent: "lightcyan",
      accentSoft: "lightgray",
      border: "lightblue",
      panelBg: "black",
      panelAltBg: "black",
      chromeBg: "black",
    },
    glacier: {
      accent: "lightblue",
      accentSoft: "gray",
      border: "blue",
      panelBg: "black",
      panelAltBg: "black",
      chromeBg: "black",
    },
    arctic: {
      accent: "cyan",
      accentSoft: "lightgray",
      border: "cyan",
      panelBg: "black",
      panelAltBg: "black",
      chromeBg: "black",
    },
  };
  const chosen = accentMap[accent] ?? accentMap.ice!;

  return {
    id: "north-frost",
    brand: "white",
    accent: chosen.accent,
    accentSoft: chosen.accentSoft,
    text: "white",
    muted: "gray",
    border: chosen.border,
    success: "lightcyan",
    warning: "yellow",
    error: "red",
    panelTitle: "white",
    background: "black",
    panelBg: chosen.panelBg,
    panelAltBg: chosen.panelAltBg,
    chromeBg: chosen.chromeBg,
    selectedFg: chosen.accent,
  };
}

export function getThemePalette(themeId: string, accent = "ice"): ThemePalette {
  return themeId === "north-frost" ? buildNorthFrostPalette(accent) : buildNorthFrostPalette(accent);
}

export function listThemePalettes(): ThemePalette[] {
  return [buildNorthFrostPalette("ice"), buildNorthFrostPalette("glacier"), buildNorthFrostPalette("arctic")];
}
