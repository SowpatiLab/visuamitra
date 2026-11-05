import React from "react";

export default function OverviewLegend({ selectedCategory, activeGroupValues, groupColorMap, legendFontSizeEm }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: "1.25em", alignItems: "center", background: "#f8fafc", padding: "0.6em 1em", borderRadius: "0.375em", border: "1px solid #e2e8f0" }}>
      <span style={{ fontWeight: "700", fontSize: legendFontSizeEm, color: "#475569" }}>
        Group Legend ({selectedCategory}):
      </span>
      {activeGroupValues.map((gVal) => {
        const color = groupColorMap[gVal];
        return (
          <div key={gVal} style={{ display: "flex", alignItems: "center", gap: "0.4em", fontSize: legendFontSizeEm, color: "#334155", fontWeight: "600" }}>
            <span style={{ width: "0.625em", height: "0.625em", borderRadius: "50%", backgroundColor: color, display: "inline-block" }}></span>
            <span>{gVal}</span>
          </div>
        );
      })}
    </div>
  );
}