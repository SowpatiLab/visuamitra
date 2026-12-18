// Known categorical color palettes
export const KNOWN_PALETTES = {
  Gender: { Male: "#1f77b4", Female: "#e377c2", Unknown: "#9467bd", M: "#1f77b4", F: "#e377c2" },
  Sex: { Male: "#1f77b4", Female: "#e377c2", 1: "#1f77b4", 2: "#e377c2", M: "#1f77b4", F: "#e377c2", XY: "#1f77b4", XX: "#e377c2" },
  Population: { EUR: "#2ca02c", AFR: "#ff7f0e", EAS: "#d62728", SAS: "#9467bd", AMR: "#8c564b" }
};

export const FALLBACK_SWATCHES = [
  "#2478d1", "#eb1c3f", "#2ca02c", "#ff7f0e", "#9467bd", 
  "#8c564b", "#e377c2", "#17becf", "#bcbd22", "#7f7f7f"
];

export const getGroupColor = (category, value, index = 0) => {
  if (!value) return "#94a3b8";
  const strVal = String(value).trim();
  
  for (const catKey of Object.keys(KNOWN_PALETTES)) {
    if (category.toLowerCase().includes(catKey.toLowerCase())) {
      const matched = KNOWN_PALETTES[catKey][strVal] || KNOWN_PALETTES[catKey][strVal.toUpperCase()];
      if (matched) return matched;
    }
  }

  return FALLBACK_SWATCHES[index % FALLBACK_SWATCHES.length];
};