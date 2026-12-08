// OverviewWaterfallPlot.jsx
import React from "react";

const ALLELE_COLORS = {
  "Allele 1": "#2478d1",
  "Allele 2": "#eb1c3f"
};

export default function OverviewWaterfallPlot({
  bars = [],
  maxAxisLen = 500,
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

  const totalSlots = Math.max(bars.length, 1);
  const slotWidth = plotWidth / totalSlots;
  const barGap = totalSlots > 80 ? 0 : totalSlots > 40 ? 1.5 : 3;
  const barWidth = totalSlots > 80 ? slotWidth : Math.max(slotWidth - barGap, 1.5);

  const getY = (val) => padding.top + plotHeight - ((val / maxAxisLen) * plotHeight);

  const validCount = bars.filter((b) => !b.isMissing).length;
  const missingCount = bars.length - validCount;

  // Compute Mean + 3 Standard Deviations cutoff across valid alleles
  const sdStats = React.useMemo(() => {
    const lengths = bars
      .filter((b) => !b.isMissing && typeof b.rawAlleleLength === "number")
      .map((b) => b.rawAlleleLength);

    const n = lengths.length;
    if (n === 0) return { mean: 0, sd: 0, cutoff: Infinity, outlierCount: 0 };

    const mean = lengths.reduce((sum, v) => sum + v, 0) / n;
    const variance = lengths.reduce((sum, v) => sum + Math.pow(v - mean, 2), 0) / n;
    const sd = Math.sqrt(variance);
    const cutoff = mean + 3 * sd;
    const outlierCount = lengths.filter((v) => v > cutoff).length;

    return { mean, sd, cutoff, outlierCount };
  }, [bars]);

  const xTickIndices = React.useMemo(() => {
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
            {sdStats.outlierCount > 0 && (
              <span>
                {" "}• <strong>{sdStats.outlierCount}</strong> {sdStats.outlierCount === 1 ? "outlier" : "outliers"} (&gt; +3 SD: {sdStats.cutoff.toFixed(1)} bp)
              </span>
            )}
          </div>
        </div>

        {/* LEGIBLE ALLELE LEGEND */}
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
          {Object.entries(ALLELE_COLORS).map(([label, color]) => (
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
          {missingCount > 0 && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "0.4em",
                fontSize: legendFontSizeEm,
                color: "#64748b",
                fontWeight: "600"
              }}
            >
                {sdStats.outlierCount > 0 && (
              <span>
                {" "}• <strong>{sdStats.outlierCount}</strong> {sdStats.outlierCount === 1 ? "outlier" : "outliers"} (&gt; +3 SD: {sdStats.cutoff.toFixed(1)} bp)
              </span>
            )}
            </div>
          )}
        </div>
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

        {/* +3 SD OUTLIER THRESHOLD LINE */}
        {Number.isFinite(sdStats.cutoff) && sdStats.cutoff > 0 && sdStats.cutoff <= maxAxisLen && (
          <g>
            <line
              x1={padding.left}
              y1={getY(sdStats.cutoff)}
              x2={chartWidth - padding.right}
              y2={getY(sdStats.cutoff)}
              stroke="#111827"
              strokeWidth="1.25"
              strokeDasharray="5,4"
            />
            <text
              x={chartWidth - padding.right - 4}
              y={getY(sdStats.cutoff) - 5}
              textAnchor="end"
              style={{ fontSize: tickFontSizeEm, fill: "#111827", fontWeight: "600" }}
            >
              +3 SD ({sdStats.cutoff.toFixed(1)} bp)
            </text>
          </g>
        )}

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
          const color = ALLELE_COLORS[bar.alleleType] || "#2478d1";

          if (bar.isMissing) {
            // Preserve exact bar breadth space empty, with subtle baseline indicator & hover hit-box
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
          const isOutlier = sdStats.outlierCount > 0 && bar.rawAlleleLength > sdStats.cutoff;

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
              fillOpacity={sdStats.outlierCount > 0 ? (isOutlier ? 1 : 0.42) : 1}
              stroke={isHovered ? "#0f172a" : "none"}
              strokeWidth={isHovered ? 1.5 : 0}
              onMouseEnter={(e) => handlePointHover(e, bar)}
              onMouseLeave={handlePointLeave}
              style={{ cursor: "pointer" }}
            />
          );
        })}
      </svg>
    </div>
  );
}