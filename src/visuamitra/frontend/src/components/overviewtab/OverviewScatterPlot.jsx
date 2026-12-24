import React from "react";

export default function OverviewScatterPlot({
  title,
  subtitle,
  fullMotif,
  points,
  maxAxisLen,
  maxYValue,
  yValueKey, // 'methylation' or 'lpmCount'
  yAxisFormatter, // e.g. (v) => `${(v * 100).toFixed(0)}%`
  yAxisLabel,
  groupColorMap,
  activePt,
  handlePointHover,
  handlePointLeave,
  metaFontSizeEm,
  tickFontSizeEm
}) {
  const chartWidth = 540;
  const chartHeight = 420;
  const padding = { top: 30, right: 35, bottom: 55, left: 65 };
  const plotWidth = chartWidth - padding.left - padding.right;
  const plotHeight = chartHeight - padding.top - padding.bottom;

  const getX = (len) => padding.left + (len / maxAxisLen) * plotWidth;
  const getY = (val) => padding.top + plotHeight - ((val / maxYValue) * plotHeight);

  const pointRadius = points.length > 100 ? 3.5 : 4.5;

  const motifHoverProps = fullMotif
    ? {
        onMouseEnter: (e) => handlePointHover(e, { type: "motif", motif: fullMotif }),
        onMouseMove: (e) => handlePointHover(e, { type: "motif", motif: fullMotif }),
        onMouseLeave: handlePointLeave
      }
    : {};

  return (
    <div style={{ flex: 1, minWidth: "0", border: "0.0625em solid #f0f0f0", padding: "0.75em", borderRadius: "0.375em" }}>
      <div style={{ marginBottom: "0.875em" }}>
        <h4 style={{ margin: 0, fontSize: "1em", fontWeight: "bold", color: "#333" }}>{title}</h4>
        <div
          {...motifHoverProps}
          style={{
            fontSize: metaFontSizeEm,
            color: "#666",
            marginTop: "0.125em",
            cursor: fullMotif ? "help" : "default",
            display: "inline-block"
          }}
        >
          {subtitle} | Plotting <strong>{points.length}</strong> alleles in total
        </div>
      </div>

      <svg width="100%" height={chartHeight} viewBox={`0 0 ${chartWidth} ${chartHeight}`} style={{ display: "block", overflow: "visible" }}>
        {/* Y-AXIS GRID LINES */}
        {[0, 0.25, 0.5, 0.75, 1.0].map((ratio, i) => {
          const val = ratio * maxYValue;
          const yPos = getY(val);
          return (
            <g key={`y-grid-${i}`}>
              <line x1={padding.left} y1={yPos} x2={chartWidth - padding.right} y2={yPos} stroke="#f5f5f5" strokeWidth={i === 0 ? 1.5 : 1} />
              <text x={padding.left - 10} y={yPos + 4} textAnchor="end" style={{ fontSize: tickFontSizeEm, fill: "#666" }}>
                {yAxisFormatter ? yAxisFormatter(val) : Math.round(val)}
              </text>
            </g>
          );
        })}

        {/* X-AXIS GRID LINES */}
        {[0, 0.25, 0.5, 0.75, 1.0].map((ratio, i) => {
          const val = Math.round(ratio * maxAxisLen);
          const xPos = getX(val);
          return (
            <g key={`x-grid-${i}`}>
              <line x1={xPos} y1={padding.top} x2={xPos} y2={padding.top + plotHeight} stroke="#f5f5f5" strokeWidth={i === 0 ? 1.5 : 1} />
              <text x={xPos} y={padding.top + plotHeight + 16} textAnchor="middle" style={{ fontSize: tickFontSizeEm, fill: "#666" }}>
                {val}
              </text>
            </g>
          );
        })}

        {/* AXIS BORDER LINES */}
        <line x1={padding.left} y1={padding.top + plotHeight} x2={chartWidth - padding.right} y2={padding.top + plotHeight} stroke="#666" strokeWidth="1.2" />
        <line x1={padding.left} y1={padding.top} x2={padding.left} y2={padding.top + plotHeight} stroke="#666" strokeWidth="1.2" />

        {/* LABELS */}
        <text x={padding.left + plotWidth / 2} y={chartHeight - 15} textAnchor="middle" style={{ fontSize: metaFontSizeEm, fill: "#333", fontWeight: "600" }}>
          Allele Length (bp)
        </text>
        <text
          {...motifHoverProps}
          x={15}
          y={padding.top + plotHeight / 2}
          transform={`rotate(-90, 15, ${padding.top + plotHeight / 2})`}
          textAnchor="middle"
          style={{
            fontSize: metaFontSizeEm,
            fill: "#333",
            fontWeight: "600",
            cursor: fullMotif ? "help" : "default"
          }}
        >
          {yAxisLabel}
        </text>

        {/* DATA POINTS */}
        {points.map((pt, i) => {
          const cx = getX(pt.alleleLength);
          const cy = getY(pt[yValueKey]);
          const isHovered = activePt && activePt.id === pt.id;
          const r = isHovered ? pointRadius + 2.5 : pointRadius;
          const color = groupColorMap[pt.groupVal] || pt.defaultColor;

          return (
            <g key={pt.id || `dot-${i}`}>
              {pt.shape === "circle" ? (
                <circle
                  cx={cx}
                  cy={cy}
                  r={r}
                  fill={color}
                  fillOpacity={isHovered ? 1.0 : 0.85}
                  stroke={isHovered ? "#000" : "#fff"}
                  strokeWidth={isHovered ? 1.5 : 0.5}
                  onMouseEnter={(e) => handlePointHover(e, pt)}
                  onMouseLeave={handlePointLeave}
                  style={{ cursor: "pointer", transition: "all 0.1s ease" }}
                />
              ) : (
                <polygon
                  points={`${cx},${cy - r - 1.3} ${cx + r + 1.3},${cy} ${cx},${cy + r + 1.3} ${cx - r - 1.3},${cy}`}
                  fill={color}
                  fillOpacity={isHovered ? 1.0 : 0.85}
                  stroke={isHovered ? "#000" : "#fff"}
                  strokeWidth={isHovered ? 1.5 : 0.5}
                  onMouseEnter={(e) => handlePointHover(e, pt)}
                  onMouseLeave={handlePointLeave}
                  style={{ cursor: "pointer", transition: "all 0.1s ease" }}
                />
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}