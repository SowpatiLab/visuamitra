import React from "react";

export default function OverviewLegend({
  selectedCategory,
  activeGroupValues,
  groupColorMap,
  legendFontSizeEm,
  vertical = false
}) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: vertical ? "column" : "row",
        flexWrap: vertical ? "nowrap" : "wrap",
        gap: vertical ? "0.6em" : "1.25em",
        alignItems: vertical ? "flex-start" : "center",
        background: "#f8fafc",
        padding: "0.75em 1em",
        borderRadius: "0.375em",
        border: "1px solid #e2e8f0",
        minWidth: vertical ? "180px" : undefined,
        maxWidth: vertical ? "240px" : undefined,
        boxSizing: "border-box"
      }}
    >
      <span
        style={{
          fontWeight: "700",
          fontSize: legendFontSizeEm,
          color: "#475569",
          borderBottom: vertical ? "1px solid #e2e8f0" : "none",
          paddingBottom: vertical ? "0.4em" : 0,
          width: vertical ? "100%" : "auto"
        }}
      >
        {selectedCategory}
      </span>

      <div
        style={{
          display: "flex",
          flexDirection: vertical ? "column" : "row",
          flexWrap: vertical ? "nowrap" : "wrap",
          gap: vertical ? "0.45em" : "1.25em"
        }}
      >
        {activeGroupValues.map((gVal) => {
          const color = groupColorMap[gVal];
          return (
            <div
              key={gVal}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "0.5em",
                fontSize: legendFontSizeEm,
                color: "#334155",
                fontWeight: "600"
              }}
            >
              <span
                style={{
                  width: "0.65em",
                  height: "0.65em",
                  borderRadius: "50%",
                  backgroundColor: color,
                  display: "inline-block",
                  flexShrink: 0
                }}
              />
              <span>{gVal}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}