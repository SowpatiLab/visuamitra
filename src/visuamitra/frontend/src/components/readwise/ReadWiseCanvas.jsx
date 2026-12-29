import React, { useMemo, useState, useRef, useEffect } from "react";
import { getCanonicalMotif } from "../../utils/colorUtils";

const HAPLOTYPE_COLORS = {
  H1: "#4B0082",      // Haplotype 1 (dark purple)
  H2: "#C3A1E8",      // Haplotype 2 (light lavender)
  UNKNOWN: "#808080"  // Unknown (gray)
};

const STRAND_COLORS = {
  "+": "#008060",     // Positive (+) (teal green)
  "-": "#F09000",     // Negative (-) (orange)
  UNKNOWN: "#B0B0B0"
};

function normalizeHaplotype(tag) {
  const s = String(tag || "").trim().toUpperCase();
  if (s === "H1" || s === "1" || s === "HAPLOTYPE 1" || s === "HP1") return "H1";
  if (s === "H2" || s === "2" || s === "HAPLOTYPE 2" || s === "HP2") return "H2";
  return "UNKNOWN";
}

function normalizeStrand(strand) {
  const s = String(strand || "").trim();
  if (s === "+" || s === "fwd" || s === "forward") return "+";
  if (s === "-" || s === "rev" || s === "reverse") return "-";
  return "UNKNOWN";
}

function safeParseJson(str) {
  if (!str) return null;
  if (Array.isArray(str)) return str;
  try {
    return JSON.parse(String(str).replace(/'/g, '"'));
  } catch {
    return null;
  }
}

export default function ReadWiseCanvas({
  data,
  viewMode = "decomposition", // "decomposition" | "methylation"
  selectedReads = [],
  totalSvgWidth = 1050,
  colorMap = {},
  getMethylationColor,
  loading = false,
  baseFontSize = 13,
  currentFont = "Arial, sans-serif",
  zoomFactor = 1
}) {
  const [hoverInfo, setHoverInfo] = useState(null);

  const scrollContainerRef = useRef(null);
  const [showScrollDown, setShowScrollDown] = useState(false);

  const checkScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const hasMoreBelow = el.scrollHeight > el.clientHeight + 4;
    const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 8;
    setShowScrollDown(hasMoreBelow && !atBottom);
  };

  useEffect(() => {
    checkScroll();
  }, [selectedReads, viewMode, zoomFactor, loading]);

  const handleScrollDownClick = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    el.scrollBy({ top: Math.max(240, el.clientHeight * 0.7), behavior: "smooth" });
  };

  const motifLen = Math.max(1, (data?.Motif && data.Motif !== "NA" ? data.Motif.length : 1));
  const refCanonical = data?.Motif && data.Motif !== "NA"
    ? getCanonicalMotif(data.Motif, data.Motif)
    : "";

  // Group reads: H1 on top, H2 in middle, UNKNOWN at bottom; within each group sort by length desc
  const { orderedReads, separatorIndices, maxBp } = useMemo(() => {
    if (!data?.samples || !selectedReads.length) {
      return { orderedReads: [], separatorIndices: [], maxBp: 100 };
    }

    const enriched = selectedReads
      .map((key) => {
        const entry = data.samples[key];
        if (!entry) return null;
        const hap = normalizeHaplotype(entry.Haplotag);
        const strand = normalizeStrand(entry.Strand);
        const len = Number(entry.trackLengths?.[0] ?? entry.alleleLen1 ?? 0);
        return { key, entry, hap, strand, len };
      })
      .filter(Boolean);

    const groupH1 = enriched
      .filter((r) => r.hap === "H1")
      .sort((a, b) => b.len - a.len);

    const groupH2 = enriched
      .filter((r) => r.hap === "H2")
      .sort((a, b) => b.len - a.len);

    const groupUnk = enriched
      .filter((r) => r.hap === "UNKNOWN")
      .sort((a, b) => b.len - a.len);

    const groups = [groupH1, groupH2, groupUnk].filter((g) => g.length > 0);
    const ordered = [];
    const seps = [];

    groups.forEach((g, idx) => {
      if (idx > 0) seps.push(ordered.length);
      ordered.push(...g);
    });

    const maxLen = ordered.reduce((m, r) => Math.max(m, r.len), 10);

    return {
      orderedReads: ordered,
      separatorIndices: seps,
      maxBp: Math.ceil(maxLen / 10) * 10
    };
  }, [data, selectedReads]);

  if (loading) {
    return <div style={{ padding: "40px", textAlign: "center", color: "#666" }}>Loading read tracks…</div>;
  }

  if (!orderedReads.length) {
    return <div style={{ padding: "40px", textAlign: "center", color: "#666" }}>No reads available for this locus.</div>;
  }

  // Layout geometry matching the TCF4 matrix layout
  const TOP_MARGIN = 52;
  const BOTTOM_MARGIN = 58;
  const RIGHT_MARGIN = 30; 
  const Y_AXIS_WIDTH = 42;
  const BAR_W = 16;
  const BAR_GAP = 12;
  const PLOT_LEFT = Y_AXIS_WIDTH + BAR_W + BAR_GAP + BAR_W + BAR_GAP + 10;

  const plotWidth = Math.max(400, (totalSvgWidth - PLOT_LEFT - RIGHT_MARGIN) * zoomFactor);
  const svgWidth = PLOT_LEFT + plotWidth + RIGHT_MARGIN;

  // Dynamic compact row height (scales down gracefully for large read counts)
  const rowHeight = orderedReads.length <= 30 ? 18 : orderedReads.length <= 80 ? 12 : 8;
  const plotHeight = (orderedReads.length + separatorIndices.length) * rowHeight;
  const svgHeight = TOP_MARGIN + plotHeight + BOTTOM_MARGIN;

  const getRowY = (rowIdx) => {
    const gapsBefore = separatorIndices.filter((sep) => rowIdx >= sep).length;
    return TOP_MARGIN + (rowIdx + gapsBefore) * rowHeight;
  };

  const scaleX = (bp) => PLOT_LEFT + (bp / Math.max(1, maxBp)) * plotWidth;

  // Nice tick intervals for bottom (bp) and top (repeat units) axes
  const bpStep = maxBp <= 60 ? 10 : maxBp <= 150 ? 20 : maxBp <= 400 ? 50 : Math.ceil(maxBp / 6 / 50) * 50;
  const bpTicks = [];
  for (let t = 0; t <= maxBp; t += bpStep) bpTicks.push(t);

  const maxUnits = maxBp / motifLen;
  const unitStep = maxUnits <= 20 ? 5 : maxUnits <= 60 ? 10 : maxUnits <= 150 ? 20 : Math.ceil(maxUnits / 6 / 20) * 20;
  const unitTicks = [];
  for (let u = 0; u <= Math.floor(maxUnits); u += unitStep) unitTicks.push(u);

  const yTickStep = orderedReads.length <= 15 ? 2 : orderedReads.length <= 40 ? 5 : orderedReads.length <= 100 ? 10 : 25;

  const hapBarX = Y_AXIS_WIDTH + 6;
  const strandBarX = hapBarX + BAR_W + BAR_GAP;

  const getSegmentColor = (motif, copies = 0) => {
    const rawMotif = String(motif || "").toUpperCase().trim();
    const isNonRepetitive =
      copies <= 1 ||
      rawMotif.includes("N_REPETITIVE") ||
      rawMotif.includes("NON-REPETITIVE") ||
      rawMotif.includes("FLANK");

    // Strictly force grey (#bdbdbd) for non-repetitive sequences, matching DecompositionPlot.jsx
    if (isNonRepetitive || !colorMap) return "#bdbdbd";

    const canonicalKey = getCanonicalMotif(rawMotif, data?.Motif || rawMotif);
    return colorMap[canonicalKey] || colorMap[rawMotif] || "#bdbdbd";
  };

  return (
    <div style={{ width: "100%", position: "relative", fontFamily: currentFont }}>
      <div
        ref={scrollContainerRef}
        onScroll={checkScroll}
        style={{
          width: "100%",
          maxHeight: "640px",
          overflowX: "auto",
          overflowY: "auto",
          position: "relative"
        }}
      >
        <svg width={svgWidth} height={svgHeight} style={{ display: "block", background: "#fff" }}>
        {/* TOP X-AXIS: Approx. repeat units */}
        <text
          x={PLOT_LEFT + plotWidth / 2}
          y={16}
          textAnchor="middle"
          fontSize={baseFontSize - 1}
          fill="#111"
          fontWeight="600"
        >
          Approx. repeat units
        </text>
        {unitTicks.map((u) => {
          const x = scaleX(u * motifLen);
          return (
            <g key={`utick-${u}`}>
              <line x1={x} y1={TOP_MARGIN - 5} x2={x} y2={TOP_MARGIN} stroke="#111" strokeWidth="1" />
              <text x={x} y={TOP_MARGIN - 9} textAnchor="middle" fontSize={baseFontSize - 2} fill="#111">
                {u}
              </text>
            </g>
          );
        })}

        {/* Y-AXIS LABEL */}
        <text
          transform={`translate(22, ${TOP_MARGIN + plotHeight / 2}) rotate(-90)`}
          textAnchor="middle"
          fontSize={baseFontSize - 1}
          fill="#111"
          fontWeight="600"
        >
          Reads
        </text>

        {/* HAPLOTYPE & STRAND SIDEBAR BARS + MAIN ROWS */}
        {orderedReads.map((read, rowIdx) => {
          const y = getRowY(rowIdx);
          const track = read.entry.parsedDecomp?.[0] || { motifs: [], lengths: [], copies: [] };
          const methTags = safeParseJson(read.entry.Meth_tag) || [];
          const meanMethArr = safeParseJson(read.entry.Mean_meth) || [];
          const isMethValid = meanMethArr[0] !== "NA";

          let cursorBp = 0;

          return (
            <g
              key={read.key}
              onMouseLeave={() => setHoverInfo(null)}
            >
              {/* Y-axis numeric ticks */}
              {rowIdx % yTickStep === 0 && (
                <g>
                  <line x1={hapBarX - 4} y1={y + rowHeight / 2} x2={hapBarX} y2={y + rowHeight / 2} stroke="#111" strokeWidth="1" />
                  <text
                    x={hapBarX - 7}
                    y={y + rowHeight / 2 + 4}
                    textAnchor="end"
                    fontSize={baseFontSize - 3}
                    fill="#111"
                  >
                    {rowIdx}
                  </text>
                </g>
              )}

              {/* Haplotype sidebar cell */}
              <rect
                x={hapBarX}
                y={y}
                width={BAR_W}
                height={rowHeight}
                fill={HAPLOTYPE_COLORS[read.hap]}
              />

              {/* Strand sidebar cell */}
              <rect
                x={strandBarX}
                y={y}
                width={BAR_W}
                height={rowHeight}
                fill={STRAND_COLORS[read.strand]}
              />

              {/* Main plot row */}
              {viewMode === "decomposition" ? (
                <g>
                  {(track.motifs || []).map((motif, segIdx) => {
                    const segLen = Number(track.lengths?.[segIdx]) || 0;
                    if (segLen <= 0) return null;
                    const currentCopies = Number(track.copies?.[segIdx]) || 0;
                    const xStart = scaleX(cursorBp);
                    const segW = Math.max(0.5, scaleX(cursorBp + segLen) - xStart);
                    cursorBp += segLen;

                    const rawMotif = String(motif || "").toUpperCase().trim();
                    const isNonRep =
                      currentCopies <= 1 ||
                      rawMotif.includes("N_REPETITIVE") ||
                      rawMotif.includes("NON-REPETITIVE") ||
                      rawMotif.includes("FLANK");
                    const displayMotif = isNonRep
                      ? rawMotif
                      : getCanonicalMotif(rawMotif, data?.Motif || rawMotif);
                    const isHovered =
                      hoverInfo?.type === "motif" &&
                      hoverInfo.readKey === read.key &&
                      hoverInfo.itemIdx === segIdx;

                    return (
                      <rect
                        key={`${read.key}-seg-${segIdx}`}
                        x={xStart}
                        y={y}
                        width={segW}
                        height={rowHeight}
                        fill={getSegmentColor(motif, currentCopies)}
                        stroke={isHovered ? "#000" : "rgba(0,0,0,0.08)"}
                        strokeWidth={isHovered ? 1.5 : 0.4}
                        style={{ cursor: "pointer" }}
                        onMouseMove={(e) => {
                          e.stopPropagation();
                          setHoverInfo({
                            type: "motif",
                            readKey: read.key,
                            itemIdx: segIdx,
                            read,
                            motif: displayMotif,
                            copies: currentCopies,
                            len: segLen,
                            isNonRep,
                            x: e.clientX,
                            y: e.clientY
                          });
                        }}
                      />
                    );
                  })}
                </g>
              ) : (
                <g>
                  {/* Background track span for methylation row */}
                  <rect
                    x={PLOT_LEFT}
                    y={y}
                    width={Math.max(1, scaleX(read.len) - PLOT_LEFT)}
                    height={rowHeight}
                    fill="#EAEAEA"
                  />
                  {isMethValid && Array.isArray(methTags[0]) && (methTags[0][0] || []).map((pos, mIdx) => {
                    const posNum = Number(pos);
                    const lvl = Number(methTags[0][1]?.[mIdx] ?? 0);
                    const x = scaleX(posNum);
                    const w = Math.max(2.5, (2 / Math.max(1, maxBp)) * plotWidth);
                    const fill = lvl === -1 ? "#999999" : getMethylationColor ? getMethylationColor(lvl) : "#0072B2";
                    const isHovered =
                      hoverInfo?.type === "meth" &&
                      hoverInfo.readKey === read.key &&
                      hoverInfo.itemIdx === mIdx;

                    return (
                      <rect
                        key={`${read.key}-m-${mIdx}`}
                        x={x}
                        y={y}
                        width={w}
                        height={rowHeight}
                        fill={fill}
                        stroke={isHovered ? "#000" : "none"}
                        strokeWidth={isHovered ? 1.2 : 0}
                        style={{ cursor: "pointer" }}
                        onMouseMove={(e) => {
                          e.stopPropagation();
                          setHoverInfo({
                            type: "meth",
                            readKey: read.key,
                            itemIdx: mIdx,
                            read,
                            pos: posNum,
                            lvl,
                            meanMeth: meanMethArr[0],
                            x: e.clientX,
                            y: e.clientY
                          });
                        }}
                      />
                    );
                  })}
                </g>
              )}
            </g>
          );
        })}

        {/* Vertical repeat-unit gridlines inside main plot (decomposition) */}
        {viewMode === "decomposition" &&
          Array.from({ length: Math.floor(maxUnits) + 1 }, (_, i) => i).map((u) => {
            const x = scaleX(u * motifLen);
            return (
              <line
                key={`grid-${u}`}
                x1={x}
                y1={TOP_MARGIN}
                x2={x}
                y2={TOP_MARGIN + plotHeight}
                stroke="#000"
                strokeOpacity="0.12"
                strokeWidth="0.6"
                pointerEvents="none"
              />
            );
          })}

        {/* Horizontal dashed separators centered in the empty rows between H1, H2, and UNKNOWN */}
        {separatorIndices.map((sepIdx, gapIdx) => {
          const lineY = TOP_MARGIN + (sepIdx + gapIdx) * rowHeight + rowHeight / 2;
          return (
            <line
              key={`sep-${sepIdx}`}
              x1={PLOT_LEFT}
              y1={lineY}
              x2={PLOT_LEFT + plotWidth}
              y2={lineY}
              stroke="#333"
              strokeWidth="1.2"
              strokeDasharray="5,3"
              pointerEvents="none"
            />
          );
        })}

        {/* Sidebar border frames */}
        <rect x={hapBarX} y={TOP_MARGIN} width={BAR_W} height={plotHeight} fill="none" stroke="#111" strokeWidth="1" />
        <rect x={strandBarX} y={TOP_MARGIN} width={BAR_W} height={plotHeight} fill="none" stroke="#111" strokeWidth="1" />
        {/* Main plot border frame */}
        <rect x={PLOT_LEFT} y={TOP_MARGIN} width={plotWidth} height={plotHeight} fill="none" stroke="#111" strokeWidth="1.2" />

        {/* Vertical Sidebar Labels */}
        <text
          transform={`translate(${hapBarX + BAR_W / 2 + 3}, ${TOP_MARGIN + plotHeight + 8}) rotate(-90)`}
          textAnchor="end"
          fontSize={baseFontSize - 2}
          fontWeight={500}
          fill="#111"
        >
          H
        </text>
        <text
          transform={`translate(${strandBarX + BAR_W / 2 + 3}, ${TOP_MARGIN + plotHeight + 8}) rotate(-90)`}
          textAnchor="end"
          fontSize={baseFontSize - 2}
          fontWeight={500}
          fill="#111"
        >
          S
        </text>

        {/* BOTTOM X-AXIS: Sequence length (bp) */}
        {bpTicks.map((bp) => {
          const x = scaleX(bp);
          return (
            <g key={`bptick-${bp}`}>
              <line x1={x} y1={TOP_MARGIN + plotHeight} x2={x} y2={TOP_MARGIN + plotHeight + 5} stroke="#111" strokeWidth="1" />
              <text x={x} y={TOP_MARGIN + plotHeight + 19} textAnchor="middle" fontSize={baseFontSize - 2} fill="#111">
                {bp}
              </text>
            </g>
          );
        })}
        <text
          x={PLOT_LEFT + plotWidth / 2}
          y={TOP_MARGIN + plotHeight + 40}
          textAnchor="middle"
          fontSize={baseFontSize - 1}
          fill="#111"
          fontWeight="600"
        >
          Sequence length (bp)
        </text>
      </svg>
      </div>

      {showScrollDown && (
        <button
          type="button"
          onClick={handleScrollDownClick}
          title="Scroll down to view more reads"
          style={{
            position: "absolute",
            bottom: "14px",
            left: "50%",
            transform: "translateX(-50%)",
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
            padding: "6px 14px",
            borderRadius: "999px",
            border: "1px solid #cbd5e1",
            background: "rgba(255, 255, 255, 0.94)",
            color: "#1e293b",
            fontSize: "12px",
            fontWeight: "600",
            cursor: "pointer",
            boxShadow: "0 4px 12px rgba(15, 23, 42, 0.14)",
            zIndex: 20
          }}
        >
          <span>↓</span>
          <span>Scroll for more reads ({orderedReads.length})</span>
        </button>
      )}

      {/* Hover Tooltip */}
      {hoverInfo && (
        <div
          style={{
            position: "fixed",
            left: hoverInfo.x + 12,
            top: hoverInfo.y + 12,
            background: "rgba(17, 24, 39, 0.94)",
            color: "#fff",
            padding: "7px 11px",
            borderRadius: "6px",
            fontSize: "12px",
            lineHeight: "1.45",
            pointerEvents: "none",
            zIndex: 9999,
            boxShadow: "0 4px 12px rgba(0,0,0,0.22)"
          }}
        >
          {hoverInfo.type === "motif" ? (
            <>
              <div style={{ fontWeight: "700", borderBottom: "1px solid rgba(255,255,255,0.2)", paddingBottom: "2px", marginBottom: "3px" }}>
                {hoverInfo.motif} {hoverInfo.copies > 1 ? `× ${hoverInfo.copies}` : ""}
              </div>
              <div>{hoverInfo.len} bp{hoverInfo.isNonRep ? " (non-repetitive)" : ""}</div>
            </>
          ) : (
            <>
              <div style={{ fontWeight: "700", borderBottom: "1px solid rgba(255,255,255,0.2)", paddingBottom: "2px", marginBottom: "3px" }}>
                CpG Methylation:{" "}
                {hoverInfo.lvl === -1
                  ? "Ambiguous"
                  : hoverInfo.lvl === -2
                    ? "N/A"
                    : `${hoverInfo.lvl.toFixed(1)}%`}{" "}
                (at {hoverInfo.pos} bp)
              </div>
              <div>
                Read Mean Methylation:{" "}
                <strong>
                  {typeof hoverInfo.meanMeth === "number" && Number.isFinite(hoverInfo.meanMeth)
                    ? hoverInfo.meanMeth.toFixed(2)
                    : "N/A"}
                </strong>
              </div>
            </>
          )}
          <div style={{ fontSize: "11px", color: "#cbd5e1", marginTop: "4px" }}>
            {hoverInfo.read.entry.ReadID} ({hoverInfo.read.hap}, {hoverInfo.read.strand}, {hoverInfo.read.len} bp)
          </div>
        </div>
      )}
    </div>
  );
}