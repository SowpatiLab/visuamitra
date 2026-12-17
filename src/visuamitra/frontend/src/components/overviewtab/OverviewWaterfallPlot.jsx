// OverviewWaterfallPlot.jsx
import React, { useState, useMemo, useRef, useEffect } from "react";

const ALLELE_COLORS = {
  "Allele 1": "#2478d1",
  "Allele 2": "#eb1c3f"
};

export default function OverviewWaterfallPlot({
  bars = [],
  maxAxisLen = 500,
  selectedCategory = "AlleleType",
  groupColorMap = {},
  activePt,
  handlePointHover,
  handlePointLeave,
  metaFontSizeEm,
  tickFontSizeEm,
  legendFontSizeEm
}) {
  const chartWidth = 1100;
  const chartHeight = 340;
  const padding = { top: 24, right: 30, bottom: 52, left: 65 };
  const plotWidth = chartWidth - padding.left - padding.right;
  const plotHeight = chartHeight - padding.top - padding.bottom;

  // Threshold Filter State: "sd" (+k SD) or "percentile" (Top N%)
  const [filterMode, setFilterMode] = useState("sd");
  const [sdMultiplier, setSdMultiplier] = useState(3);
  const [topPercentile, setTopPercentile] = useState(5); // Top 5% default when switched
  const [isEditingThreshold, setIsEditingThreshold] = useState(false);
  const [draftValue, setDraftValue] = useState("3");
  const [thresholdTooltip, setThresholdTooltip] = useState(null); // { x, y } | null

  const inputRef = useRef(null);

  useEffect(() => {
    if (isEditingThreshold && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditingThreshold]);

  const totalSlots = Math.max(bars.length, 1);
  const slotWidth = plotWidth / totalSlots;
  const barGap = totalSlots > 80 ? 0 : totalSlots > 40 ? 1.5 : 3;
  const barWidth = totalSlots > 80 ? slotWidth : Math.max(slotWidth - barGap, 1.5);

  const getY = (val) => padding.top + plotHeight - ((val / maxAxisLen) * plotHeight);

  const getBarColor = (bar) => {
    if (selectedCategory !== "AlleleType" && bar.groupVal && groupColorMap[bar.groupVal]) {
      return groupColorMap[bar.groupVal];
    }
    return ALLELE_COLORS[bar.alleleType] || "#2478d1";
  };

  const legendEntries = useMemo(() => {
    if (selectedCategory === "AlleleType" || Object.keys(groupColorMap).length === 0) {
      return Object.entries(ALLELE_COLORS);
    }
    return Object.entries(groupColorMap);
  }, [selectedCategory, groupColorMap]);

  const validCount = bars.filter((b) => !b.isMissing).length;
  const missingCount = bars.length - validCount;

  // Compute Cutoff & Outliers dynamically for either +k SD or Top N%
  const thresholdStats = useMemo(() => {
    const lengths = bars
      .filter((b) => !b.isMissing && typeof b.rawAlleleLength === "number")
      .map((b) => b.rawAlleleLength);

    const n = lengths.length;
    if (n === 0) {
      return { cutoff: Infinity, outlierCount: 0, label: "" };
    }

    if (filterMode === "percentile") {
      const sorted = [...lengths].sort((a, b) => a - b);
      // Top N% corresponds to the (100 - N)th percentile
      const pct = Math.min(Math.max(topPercentile, 0.1), 99.9);
      const q = (100 - pct) / 100;
      const pos = q * (n - 1);
      const lower = Math.floor(pos);
      const upper = Math.ceil(pos);
      const weight = pos - lower;
      const cutoff =
        lower === upper
          ? sorted[lower]
          : sorted[lower] * (1 - weight) + sorted[upper] * weight;

      const outlierCount = lengths.filter((v) => v >= cutoff && cutoff > 0).length;
      return {
        cutoff,
        outlierCount,
        shortTag: `Top ${pct}%`,
        fullLabel: `Top ${pct}% (${cutoff.toFixed(1)} bp)`
      };
    }

    // Standard Deviation Mode: Mean + k * SD
    const mean = lengths.reduce((sum, v) => sum + v, 0) / n;
    const variance = lengths.reduce((sum, v) => sum + Math.pow(v - mean, 2), 0) / n;
    const sd = Math.sqrt(variance);
    const k = Math.max(0, sdMultiplier);
    const cutoff = mean + k * sd;
    const outlierCount = lengths.filter((v) => v > cutoff).length;

    return {
      cutoff,
      outlierCount,
      shortTag: `+${k} SD`,
      fullLabel: `+${k} SD (${cutoff.toFixed(1)} bp)`
    };
  }, [bars, filterMode, sdMultiplier, topPercentile]);

  const isOutlierBar = (val) => {
    if (thresholdStats.outlierCount === 0 || !Number.isFinite(thresholdStats.cutoff)) return false;
    return filterMode === "percentile"
      ? val >= thresholdStats.cutoff
      : val > thresholdStats.cutoff;
  };

  const openThresholdEditor = () => {
    setThresholdTooltip(null);
    setDraftValue(filterMode === "sd" ? String(sdMultiplier) : String(topPercentile));
    setIsEditingThreshold(true);
  };

  const commitThresholdEdit = () => {
    const parsed = parseFloat(draftValue);
    if (!Number.isNaN(parsed)) {
      if (filterMode === "sd" && parsed >= 0) {
        setSdMultiplier(parsed);
      } else if (filterMode === "percentile" && parsed > 0 && parsed < 100) {
        setTopPercentile(parsed);
      }
    }
    setIsEditingThreshold(false);
  };

  const handleModeSwitch = (newMode) => {
    setFilterMode(newMode);
    setDraftValue(newMode === "sd" ? String(sdMultiplier) : String(topPercentile));
  };

  const xTickIndices = useMemo(() => {
    const endRank = validCount > 0 ? validCount : totalSlots;
    if (endRank <= 0) return [];
    if (endRank === 1) return [0];

    let step = 10;
    if (endRank < 5) step = 1;
    else if (endRank <= 35) step = 5;
    else if (endRank <= 120) step = 10;
    else if (endRank <= 250) step = 20;
    else if (endRank <= 600) step = 50;
    else step = 100;

    const ranks = [1];
    const startRank = step === 1 ? 2 : step;
    const minGapToEnd = step === 1 ? 1 : Math.max(2, Math.ceil(step * 0.35));

    for (let r = startRank; r < endRank; r += step) {
      if (endRank - r >= minGapToEnd) {
        ranks.push(r);
      }
    }

    if (ranks[ranks.length - 1] !== endRank) {
      ranks.push(endRank);
    }

    return Array.from(new Set(ranks)).map((r) => r - 1);
  }, [validCount, totalSlots]);

  // Clamp threshold Y position if cutoff exceeds maxAxisLen so editor remains accessible at top of chart
  const hasFiniteCutoff = Number.isFinite(thresholdStats.cutoff) && thresholdStats.cutoff > 0;
  const isCutoffInRange = hasFiniteCutoff && thresholdStats.cutoff <= maxAxisLen;
  const lineY = isCutoffInRange ? getY(thresholdStats.cutoff) : padding.top + 14;

  return (
    <div
      style={{
        width: "100%",
        boxSizing: "border-box",
        border: "0.0625em solid #f0f0f0",
        padding: "0.75em",
        borderRadius: "0.375em",
        background: "#fff"
      }}
    >
      {/* HEADER + MATCHING INLINE LEGEND */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "0.75em",
          marginBottom: "0.875em"
        }}
      >
        <div>
          <h4 style={{ margin: 0, fontSize: "1em", fontWeight: "bold", color: "#333" }}>
            Allele Lengths of samples
          </h4>
          <div style={{ fontSize: metaFontSizeEm, color: "#666", marginTop: "0.125em" }}>
            Plotting <strong>{validCount}</strong> alleles across <strong>{bars.length}</strong> total slots
            {hasFiniteCutoff && (
              <span>
                {" "}• <strong>{thresholdStats.outlierCount}</strong>{" "}
                {thresholdStats.outlierCount === 1 ? "outlier" : "outliers"} (
                <button
                  type="button"
                  onClick={openThresholdEditor}
                  onMouseEnter={(e) => setThresholdTooltip({ x: e.clientX, y: e.clientY })}
                  onMouseMove={(e) => setThresholdTooltip({ x: e.clientX, y: e.clientY })}
                  onMouseLeave={() => setThresholdTooltip(null)}
                  style={{
                    background: "none",
                    border: "none",
                    borderBottom: "1px dashed #328547",
                    color: "#328547",
                    fontWeight: "700",
                    fontSize: "inherit",
                    padding: "0 2px",
                    cursor: "pointer"
                  }}
                >
                  {filterMode === "sd" ? `> ${thresholdStats.fullLabel}` : thresholdStats.fullLabel}
                </button>
                )
              </span>
            )}
          </div>
        </div>

        {/* LEGIBLE ALLELE LEGEND 
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: "1.25em",
            alignItems: "center",
            background: "#f8fafc",
            padding: "0.5em 0.9em",
            borderRadius: "0.375em",
            border: "1px solid #e2e8f0"
          }}
        >
          {legendEntries.map(([label, color]) => (
            <div
              key={label}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "0.4em",
                fontSize: legendFontSizeEm,
                color: "#334155",
                fontWeight: "600"
              }}
            >
              <span
                style={{
                  width: "0.75em",
                  height: "0.75em",
                  borderRadius: "0.15em",
                  backgroundColor: color,
                  display: "inline-block"
                }}
              />
              <span>{label}</span>
            </div>
          ))}
          
        </div>*/}
      </div>

      {/* WATERFALL BAR CHART SVG */}
      <svg
        width="100%"
        height={chartHeight}
        viewBox={`0 0 ${chartWidth} ${chartHeight}`}
        style={{ display: "block", overflow: "visible" }}
      >
        {/* Y-AXIS GRID LINES */}
        {[0, 0.25, 0.5, 0.75, 1.0].map((ratio, i) => {
          const val = ratio * maxAxisLen;
          const yPos = getY(val);
          return (
            <g key={`wf-y-grid-${i}`}>
              <line
                x1={padding.left}
                y1={yPos}
                x2={chartWidth - padding.right}
                y2={yPos}
                stroke="#f5f5f5"
                strokeWidth={i === 0 ? 1.5 : 1}
              />
              <text
                x={padding.left - 10}
                y={yPos + 4}
                textAnchor="end"
                style={{ fontSize: tickFontSizeEm, fill: "#666" }}
              >
                {Math.round(val)}
              </text>
            </g>
          );
        })}

        {/* X-AXIS RANK TICKS */}
        {xTickIndices.map((idx) => {
          const xCenter = padding.left + idx * slotWidth + slotWidth / 2;
          return (
            <g key={`wf-x-tick-${idx}`}>
              <line
                x1={xCenter}
                y1={padding.top + plotHeight}
                x2={xCenter}
                y2={padding.top + plotHeight + 5}
                stroke="#666"
                strokeWidth="1"
              />
              <text
                x={xCenter}
                y={padding.top + plotHeight + 17}
                textAnchor="middle"
                style={{ fontSize: tickFontSizeEm, fill: "#666" }}
              >
                #{idx + 1}
              </text>
            </g>
          );
        })}

        {/* AXIS BORDER LINES */}
        <line
          x1={padding.left}
          y1={padding.top + plotHeight}
          x2={chartWidth - padding.right}
          y2={padding.top + plotHeight}
          stroke="#666"
          strokeWidth="1.2"
        />
        <line
          x1={padding.left}
          y1={padding.top}
          x2={padding.left}
          y2={padding.top + plotHeight}
          stroke="#666"
          strokeWidth="1.2"
        />

        {/* AXIS LABELS */}
        <text
          x={padding.left + plotWidth / 2}
          y={chartHeight - 12}
          textAnchor="middle"
          style={{ fontSize: metaFontSizeEm, fill: "#333", fontWeight: "600" }}
        >
          Samples Alleles
        </text>
        <text
          x={15}
          y={padding.top + plotHeight / 2}
          transform={`rotate(-90, 15, ${padding.top + plotHeight / 2})`}
          textAnchor="middle"
          style={{ fontSize: metaFontSizeEm, fill: "#333", fontWeight: "600" }}
        >
          Allele Length (bp)
        </text>

        {/* WATERFALL BARS */}
        {bars.map((bar, i) => {
          const xPos = padding.left + i * slotWidth + (slotWidth - barWidth) / 2;
          const isHovered = activePt && activePt.id === bar.id;
          const color = getBarColor(bar);

          if (bar.isMissing) {
            return (
              <g key={bar.id || `wf-empty-${i}`}>
                <line
                  x1={xPos}
                  y1={padding.top + plotHeight - 1}
                  x2={xPos + barWidth}
                  y2={padding.top + plotHeight - 1}
                  stroke={color}
                  strokeWidth={isHovered ? 2 : 1}
                  strokeDasharray="2,2"
                  opacity={0.45}
                />
                <rect
                  x={xPos}
                  y={padding.top}
                  width={barWidth}
                  height={plotHeight}
                  fill="transparent"
                  onMouseEnter={(e) => handlePointHover(e, bar)}
                  onMouseLeave={handlePointLeave}
                  style={{ cursor: "pointer" }}
                />
              </g>
            );
          }

          const yTop = getY(bar.rawAlleleLength);
          const barHeight = Math.max(padding.top + plotHeight - yTop, 1.5);
          const outlier = isOutlierBar(bar.rawAlleleLength);

          return (
            <rect
              key={bar.id || `wf-bar-${i}`}
              x={xPos}
              y={yTop}
              width={barWidth}
              height={barHeight}
              rx={barWidth > 6 ? 1.5 : 0}
              shapeRendering={totalSlots > 80 ? "crispEdges" : "auto"}
              fill={color}
              fillOpacity={thresholdStats.outlierCount > 0 ? (outlier ? 1 : 0.42) : 1}
              stroke={isHovered ? "#0f172a" : "none"}
              strokeWidth={isHovered ? 1.5 : 0}
              onMouseEnter={(e) => handlePointHover(e, bar)}
              onMouseLeave={handlePointLeave}
              style={{ cursor: "pointer" }}
            />
          );
        })}

        {/* INTERACTIVE THRESHOLD LINE & CLICK-TO-EDIT LABEL */}
        {hasFiniteCutoff && (
          <g>
            {isCutoffInRange && (
              <line
                x1={padding.left}
                y1={lineY}
                x2={chartWidth - padding.right}
                y2={lineY}
                stroke="#111827"
                strokeWidth="1.25"
                strokeDasharray="5,4"
              />
            )}

            {!isEditingThreshold ? (
              <g
                onClick={openThresholdEditor}
                onMouseEnter={(e) => setThresholdTooltip({ x: e.clientX, y: e.clientY })}
                onMouseMove={(e) => setThresholdTooltip({ x: e.clientX, y: e.clientY })}
                onMouseLeave={() => setThresholdTooltip(null)}
                style={{ cursor: "pointer" }}
              >
                <text
                  x={chartWidth - padding.right - 4}
                  y={Math.max(padding.top + 12, lineY - 6)}
                  textAnchor="end"
                  style={{
                    fontSize: tickFontSizeEm,
                    fill: "#111827",
                    fontWeight: "700",
                    textDecoration: "underline dotted"
                  }}
                >
                  {thresholdStats.fullLabel} ✎
                </text>
              </g>
            ) : (
              <foreignObject
                x={chartWidth - padding.right - 295}
                y={Math.max(2, lineY - 38)}
                width={295}
                height={34}
              >
                <div
                  xmlns="http://www.w3.org/1999/xhtml"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "flex-end",
                    gap: "4px",
                    background: "#ffffff",
                    border: "1px solid #328547",
                    borderRadius: "5px",
                    padding: "2px 6px",
                    boxShadow: "0 2px 6px rgba(0,0,0,0.14)",
                    fontSize: "12px",
                    fontFamily: "inherit"
                  }}
                  onMouseDown={(e) => e.stopPropagation()}
                >
                  {/* Mode Toggle: SD vs Top % */}
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleModeSwitch("sd");
                    }}
                    style={{
                      padding: "2px 6px",
                      borderRadius: "3px",
                      border: "none",
                      fontWeight: "700",
                      fontSize: "11px",
                      cursor: "pointer",
                      background: filterMode === "sd" ? "#328547" : "#f1f5f9",
                      color: filterMode === "sd" ? "#fff" : "#475569"
                    }}
                  >
                    SD
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleModeSwitch("percentile");
                    }}
                    style={{
                      padding: "2px 6px",
                      borderRadius: "3px",
                      border: "none",
                      fontWeight: "700",
                      fontSize: "11px",
                      cursor: "pointer",
                      background: filterMode === "percentile" ? "#328547" : "#f1f5f9",
                      color: filterMode === "percentile" ? "#fff" : "#475569"
                    }}
                  >
                    Top %
                  </button>

                  {/* Numeric Input */}
                  <input
                    ref={inputRef}
                    type="number"
                    step={filterMode === "sd" ? "0.5" : "1"}
                    min={filterMode === "sd" ? "0" : "0.1"}
                    max={filterMode === "percentile" ? "99" : undefined}
                    value={draftValue}
                    onChange={(e) => setDraftValue(e.target.value)}
                    onBlur={commitThresholdEdit}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") commitThresholdEdit();
                      if (e.key === "Escape") setIsEditingThreshold(false);
                    }}
                    style={{
                      width: "52px",
                      padding: "2px 4px",
                      fontSize: "12px",
                      fontWeight: "700",
                      border: "1px solid #cbd5e1",
                      borderRadius: "3px",
                      textAlign: "right",
                      outline: "none"
                    }}
                  />
                  <span style={{ color: "#475569", fontWeight: "600", fontSize: "11px" }}>
                    {filterMode === "sd" ? "SD" : "%"}
                  </span>
                </div>
              </foreignObject>
            )}
          </g>
        )}
      </svg>
      {thresholdTooltip && !isEditingThreshold && (
        <div
          style={{
            position: "fixed",
            left: thresholdTooltip.x,
            top: thresholdTooltip.y - 12,
            transform: "translate(-50%, -100%)",
            zIndex: 99999,
            background: "rgba(15, 23, 42, 0.94)",
            backdropFilter: "blur(6px)",
            color: "#f8fafc",
            padding: "0.55em 0.8em",
            borderRadius: "0.5em",
            boxShadow: "0 10px 25px -5px rgba(0, 0, 0, 0.3), 0 8px 10px -6px rgba(0, 0, 0, 0.3)",
            border: "1px solid rgba(255, 255, 255, 0.15)",
            fontSize: metaFontSizeEm,
            pointerEvents: "none",
            whiteSpace: "nowrap"
          }}
        >
          <div style={{ fontWeight: "700", color: "#38bdf8", marginBottom: "0.15em" }}>
            Click to customize threshold
          </div>
          <div style={{ color: "#e2e8f0" }}>
            Edit <strong>SD</strong> value or switch to <strong>Top %</strong>
          </div>
        </div>
      )}
    </div>
  );
}