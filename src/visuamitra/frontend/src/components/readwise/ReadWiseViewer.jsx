import React, { useState, useMemo, useRef, useEffect } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { generateMotifColors, getCanonicalMotif, getMethylationColorFactory, getVisibleColorMap } from "../../utils/colorUtils";
import NavigationControls from "../viewer/NavigationControls";
import VisualizerCanvas from "../viewer/VisualizerCanvas";
import ZoomControls from "../viewer/ZoomControls";
import MetadataDisplay from "../MetaData";
import ChromosomeIdeogram from "../ChromosomeIdeogram";
import SettingsPanel from "../SettingsPanel";
import Legend from "../Legend";
import SamplePicker from "../SamplePicker";
import DownloadManager from "../DownloadManager";
import { getReadWiseSession, setReadWiseSession } from "./utils/readWiseStore";
import { loadLocusFromFile, indexReadWiseTSV } from "./utils/parseReadWiseTSV";
import ReadWiseCanvas from "./ReadWiseCanvas";
import Tooltip from "../motifTooltip";

const EMPTY_OBJ = {};
const EMPTY_ARR = [];

export default function ReadWiseViewer() {
  const navigate = useNavigate();
  const location = useLocation();

  const [session, setSession] = useState(() => {
    const stored = getReadWiseSession();
    if (stored?.lociIndex?.length) return stored;
    return {
      file: location.state?.file || null,
      fileName: location.state?.fileName || "Reads TSV",
      header: [],
      lociIndex: []
    };
  });
  const [reindexing, setReindexing] = useState(
    () => !getReadWiseSession()?.lociIndex?.length && Boolean(location.state?.file)
  );

  const { file, fileName = "Reads TSV", header = [], lociIndex = [] } = session;
  const locusCacheRef = useRef(new Map());

  const locusStorageKey = fileName ? `readwise_locus_${fileName}` : null;
  const modeStorageKey = fileName ? `readwise_mode_${fileName}` : null;

  const [selectedIdx, setSelectedIdx] = useState(() => {
    if (!locusStorageKey) return 0;
    const saved = Number(sessionStorage.getItem(locusStorageKey));
    return Number.isInteger(saved) && saved >= 0 ? saved : 0;
  });
  const [activeRow, setActiveRow] = useState(null);
  const [locusLoading, setLocusLoading] = useState(false);
  const [viewMode, setViewMode] = useState(() => {
    if (!modeStorageKey) return "decomposition";
    return sessionStorage.getItem(modeStorageKey) || "decomposition";
  });
  const [zoomFactor, setZoomFactor] = useState(1);
  const [showSettings, setShowSettings] = useState(false);
  const [settings, setSettings] = useState({
    palette: "Observable10",
    font: "Arial, sans-serif",
    theme: "light",
    methPalette: "viridis",
    baseFontSize: 15
  });
  const [motifOverrideColors, setMotifOverrideColors] = useState({});
  const [hoverX, setHoverX] = useState(null);
  const [isMetadataExpanded, setIsMetadataExpanded] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportAllReads, setExportAllReads] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedReadIndices, setSelectedReadIndices] = useState([]);

  const visualizerRef = useRef(null);
  const legendRef = useRef(null);
  const metadataRef = useRef(null);
  const titleRef = useRef(null);
  const headerLegendRef = useRef(null);

  const locusMeta = lociIndex[selectedIdx];
  const row = activeRow || locusMeta || EMPTY_OBJ;
  const availableReads = row.readOrder || EMPTY_ARR;

  const READS_PER_PAGE = 100;

  // Re-index from the persisted File object after a browser refresh
  useEffect(() => {
    if (session.lociIndex.length > 0 || !session.file) return;
    let cancelled = false;

    setReindexing(true);
    indexReadWiseTSV(session.file)
      .then(({ header: nextHeader, lociIndex: nextIndex }) => {
        if (cancelled) return;
        const restored = {
          file: session.file,
          fileName: session.fileName || session.file.name,
          header: nextHeader,
          lociIndex: nextIndex
        };
        setReadWiseSession(restored);
        setSession(restored);
      })
      .finally(() => {
        if (!cancelled) setReindexing(false);
      });

    return () => {
      cancelled = true;
    };
  }, [session.file, session.fileName, session.lociIndex.length]);

  // Persist current locus & view mode for browser refreshes
  useEffect(() => {
    if (!locusStorageKey || !lociIndex.length) return;
    sessionStorage.setItem(locusStorageKey, String(selectedIdx));
  }, [locusStorageKey, selectedIdx, lociIndex.length]);

  useEffect(() => {
    if (!modeStorageKey) return;
    sessionStorage.setItem(modeStorageKey, viewMode);
  }, [modeStorageKey, viewMode]);

  // Safety clamp in case a new file with the same name has fewer loci
  useEffect(() => {
    if (lociIndex.length > 0 && selectedIdx >= lociIndex.length) {
      setSelectedIdx(0);
    }
  }, [lociIndex.length, selectedIdx]);

  // Lazy-load the selected locus on demand (cached per session)
  useEffect(() => {
    if (!file || !locusMeta) return;
    let cancelled = false;

    if (locusCacheRef.current.has(selectedIdx)) {
      setActiveRow(locusCacheRef.current.get(selectedIdx));
      return;
    }

    setLocusLoading(true);
    loadLocusFromFile(file, header, locusMeta, fileName)
      .then((parsed) => {
        if (cancelled) return;
        locusCacheRef.current.set(selectedIdx, parsed);
        setActiveRow(parsed);
      })
      .finally(() => {
        if (!cancelled) setLocusLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [file, header, fileName, locusMeta, selectedIdx]);

  // Reset selected reads, page, and zoom when switching locus
  useEffect(() => {
    setSelectedReadIndices((prev) => {
      if (prev.length === 0 && availableReads.length === 0) return prev;
      return availableReads.map((_, i) => i);
    });
    setCurrentPage(1);
    setZoomFactor(1);
  }, [selectedIdx, availableReads]);

  const totalPages = Math.max(1, Math.ceil(selectedReadIndices.length / READS_PER_PAGE));
  const paginatedIndices = useMemo(() => {
    const startIdx = (currentPage - 1) * READS_PER_PAGE;
    return selectedReadIndices.slice(startIdx, startIdx + READS_PER_PAGE);
  }, [selectedReadIndices, currentPage]);

  // Crisp locus + read summary computed over currently selected reads
  const readSummary = useMemo(() => {
    const samples = row.samples || {};
    let h1 = 0, h2 = 0, unk = 0;
    let plus = 0, minus = 0;
    let minLen = Infinity, maxLen = 0;
    let methSum = 0, methCount = 0;

    selectedReadIndices.forEach((idx) => {
      const entry = samples[availableReads[idx]];
      if (!entry) return;

      const hap = String(entry.Haplotag || "").trim().toUpperCase();
      if (hap === "H1" || hap === "1" || hap === "HP1") h1++;
      else if (hap === "H2" || hap === "2" || hap === "HP2") h2++;
      else unk++;

      const strand = String(entry.Strand || "").trim();
      if (strand === "+") plus++;
      else if (strand === "-") minus++;

      const len = Number(entry.alleleLen1 ?? entry.trackLengths?.[0] ?? 0);
      if (len > 0) {
        if (len < minLen) minLen = len;
        if (len > maxLen) maxLen = len;
      }

      try {
        const parsed = typeof entry.Mean_meth === "string"
          ? JSON.parse(entry.Mean_meth.replace(/'/g, '"'))
          : entry.Mean_meth;
        const val = Array.isArray(parsed) ? parsed[0] : parsed;
        if (typeof val === "number" && Number.isFinite(val)) {
          methSum += val;
          methCount++;
        }
      } catch {
        // ignore unparseable methylation value
      }
    });

    const span = Number(row.End) - Number(row.Start);
    const motif = row.Motif && row.Motif !== "NA" ? row.Motif : "";

    return {
      total: selectedReadIndices.length,
      h1, h2, unk,
      plus, minus,
      lenRange: minLen !== Infinity ? `${minLen}–${maxLen} bp` : "—",
      meanMeth: methCount > 0 ? `${(methSum / methCount).toFixed(2)} (${methCount}/${selectedReadIndices.length})` : "—",
      span: Number.isFinite(span) && span > 0 ? `${span} bp` : null,
      motif,
      motifDisplay: motif.length > 20 ? `${motif.slice(0, 20)}…` : (motif || "N/A"),
      motifSize: motif ? motif.length : null
    };
  }, [row, selectedReadIndices, availableReads]);

  const activePaletteSwatches = useMemo(() => {
    const paletteMap = {
      Tableau: ["#4e79a7", "#f28e2c", "#e15759", "#76b7b2", "#59a14f", "#edc949", "#af7aa1", "#ff9da7", "#9c755f", "#bab0ab"],
      Observable10: ["#1f77b4", "#ff7f0e", "#2ca02c", "#d62728", "#9467bd", "#8c564b", "#e377c2", "#7f7f7f", "#bcbd22", "#17becf"],
      Set1: ["#e41a1c", "#377eb8", "#4daf4a", "#984ea3", "#ff7f00", "#ffff33", "#a65628", "#f781bf", "#999999"],
      Set2: ["#66c2a5", "#fc8d62", "#8da0cb", "#e78ac3", "#a6d854", "#ffd92f", "#e5c494", "#b3b3b3"],
      Set3: ["#8dd3c7", "#ffffb3", "#bebada", "#fb8072", "#80b1d3", "#fdb462", "#b3de69", "#fccde5", "#bc80bd", "#ccebc5", "#ffed6f"],
      Paired: ["#a6cee3", "#1f78b4", "#b2df8a", "#33a02c", "#fb9a99", "#e31a1c", "#fdbf6f", "#ff7f00", "#cab2d6", "#6a3d9a", "#ffff99", "#b15928"],
      Dark2: ["#1b9e77", "#d95f02", "#7570b3", "#e7298a", "#66a61e", "#e6ab02", "#a6761d", "#666666"],
      Accent: ["#7fc97f", "#beaed4", "#fdc086", "#ffff99", "#386cb0", "#f0027f", "#bf5b17", "#666666"],
      Pastel1: ["#fbb4ae", "#b3cde3", "#ccebc5", "#decbe4", "#fed9a6", "#ffffcc", "#e5d8bd", "#fddaec", "#f2f2f2"],
      Pastel2: ["#b3e2cd", "#f4cae4", "#cbd5e8", "#fdcdac", "#e6f5c9", "#fff2ae", "#f1e2cc"]
    };
    return paletteMap[settings.palette] || paletteMap.Observable10;
  }, [settings.palette]);

  const colorMap = useMemo(() => {
    if (!row?.Chrom) return {};
    const allMotifs = new Set();
    if (row.Motif) allMotifs.add(getCanonicalMotif(row.Motif, row.Motif));

    Object.values(row.samples || {}).forEach((entry) => {
      (entry.parsedDecomp || []).forEach((track) => {
        (track.motifs || []).forEach((m, i) => {
          if (m && track.copies?.[i] > 1) {
            const raw = m.trim().toUpperCase();
            if (!raw.includes("N_REPETITIVE") && !raw.includes("FLANK")) {
              allMotifs.add(getCanonicalMotif(raw, row.Motif?.toUpperCase()));
            }
          }
        });
      });
    });

    const generated = generateMotifColors(Array.from(allMotifs), settings.palette, row.Motif);
    Object.entries(motifOverrideColors).forEach(([m, color]) => {
      if (color) generated[m] = color;
    });
    return generated;
  }, [row, settings.palette, motifOverrideColors]);

  const visibleColorMap = useMemo(
    () => getVisibleColorMap(row, paginatedIndices, availableReads, colorMap),
    [row, paginatedIndices, availableReads, colorMap]
  );

  const getMethylationColor = useMemo(
    () => getMethylationColorFactory(settings.methPalette),
    [settings.methPalette]
  );

  const currentFontSize = settings.baseFontSize || 13;
  const alleleMax = row.maxAlleleLen || 100;

  const RIGHT_MARGIN = 30;
  const BASE_WIDTH = 1200;
  const isWideFont = settings.font.toLowerCase().includes("mono") || settings.font.toLowerCase().includes("courier");
  const estimatedCharWidth = isWideFont ? currentFontSize * 0.75 : currentFontSize * 0.6;
  const DYNAMIC_LEFT_MARGIN = Math.max(140, estimatedCharWidth * 9);
  const drawWidth = (BASE_WIDTH - DYNAMIC_LEFT_MARGIN - RIGHT_MARGIN) * zoomFactor;
  const totalSvgWidth = drawWidth + DYNAMIC_LEFT_MARGIN + RIGHT_MARGIN;
  const scaleX = (v) => DYNAMIC_LEFT_MARGIN + (v / alleleMax) * drawWidth;

  if (reindexing) {
    return (
      <div style={{ padding: "3rem", textAlign: "center" }}>
        <p>Restoring {fileName}…</p>
      </div>
    );
  }

  if (!lociIndex.length) {
    return (
      <div style={{ padding: "3rem", textAlign: "center" }}>
        <p>No read-wise TSV data loaded.</p>
        <button onClick={() => navigate("/upload")}>← Back to Upload</button>
      </div>
    );
  }

  return (
    <div style={{
      width: "100%",
      minHeight: "100vh",
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      fontFamily: settings.font,
      fontSize: `${currentFontSize / 16}em`,
      background: settings.theme === "dark" ? "#111" : "#fafafa",
      color: settings.theme === "dark" ? "#eee" : "#000",
      padding: "1.875em 0"
    }}>
      {/* Sticky Navigation Bar with Anchored View Settings */}
      <div style={{
        position: "sticky",
        top: 0,
        zIndex: 50,
        width: "100%",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        padding: "0.5em 0",
        background: settings.theme === "dark" ? "#111" : "#fafafa",
        borderBottom: "1px solid rgba(0,0,0,0.08)",
        boxShadow: "0 2px 6px rgba(0,0,0,0.04)"
      }}>
        <NavigationControls
          onPrev={() => setSelectedIdx((i) => Math.max(0, i - 1))}
          onNext={() => setSelectedIdx((i) => Math.min(lociIndex.length - 1, i + 1))}
          hasNext={selectedIdx < lociIndex.length - 1}
          rows={lociIndex}
          selectedIdx={selectedIdx}
          onSelect={(idx) => setSelectedIdx(idx)}
          baseFontSize={currentFontSize}
          theme={settings.theme}
          onOpenSettings={() => setShowSettings((prev) => !prev)}
          settingsPanel={
            showSettings && (
              <SettingsPanel
                settings={settings}
                onChange={setSettings}
                onClose={() => setShowSettings(false)}
              />
            )
          }
        />

        {viewMode !== "overview" && totalPages > 1 && (
          <div style={{ display: "flex", alignItems: "center", gap: "0.75em", marginTop: "0.5em", fontSize: "0.9em" }}>
            <span style={{ fontSize: "0.85em", fontWeight: "700", letterSpacing: "0.05em", textTransform: "uppercase", color: "#64748b", paddingRight: "0.65em", borderRight: "1px solid #cbd5e1" }}>
              Reads
            </span>
            <button disabled={currentPage === 1} onClick={() => setCurrentPage((p) => p - 1)} style={{ ...paginationBtnStyle, opacity: currentPage === 1 ? 0.45 : 1 }}>
              ← Prev {READS_PER_PAGE}
            </button>
            <span style={{ fontWeight: "600" }}>
              Page {currentPage} of {totalPages} ({selectedReadIndices.length} Reads)
            </span>
            <button disabled={currentPage === totalPages} onClick={() => setCurrentPage((p) => p + 1)} style={{ ...paginationBtnStyle, opacity: currentPage === totalPages ? 0.45 : 1 }}>
              Next {READS_PER_PAGE} →
            </button>
          </div>
        )}
      </div>

      {/* Chromosome Ideogram */}
      <div style={{ marginTop: "-0.95em", marginBottom: "3.75em", position: "relative" }}>
        {row.Chrom && (
          <ChromosomeIdeogram chr={row.Chrom} start={Number(row.Start)} end={Number(row.End)} height={80} chrHeight={900} chrWidth={20} />
        )}
      </div>

      {/* 3x2 Pill Grid */}
      <div style={{ width: "100%", display: "flex", justifyContent: "center" }}>
        <div
          ref={metadataRef}
          style={{
            width: `${BASE_WIDTH - 90}px`,
            marginLeft: "-12.5em",
            marginBottom: "1em",
            display: "flex",
            justifyContent: "center"
          }}
        >
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
              gap: "0.5em 0.75em",
              width: "100%",
              maxWidth: "860px",
              fontSize: `${currentFontSize - 1}px`
            }}
          >
            <div style={summaryPillStyle}>
              <span style={pillLabelStyle}>Locus</span>
              <span style={pillValueStyle}>
                {row.Chrom}:{row.Start}–{row.End}
                {readSummary.span ? <span style={pillSubStyle}> ({readSummary.span})</span> : null}
              </span>
            </div>

            <div style={summaryPillStyle}>
              <span style={pillLabelStyle}>Motif</span>
              <span style={{ ...pillValueStyle, overflow: "visible" }}>
                {readSummary.motif.length > 14 ? (
                  <Tooltip
                    text={readSummary.motif}
                    subtitle={`Length: ${readSummary.motifSize} bp`}
                  >
                    <span style={{ color: "#328547", borderBottom: "1px dotted #888", cursor: "zoom-in" }}>
                      {readSummary.motif.slice(0, 14)}…
                    </span>
                  </Tooltip>
                ) : (
                  <span style={{ color: "#328547" }}>{readSummary.motif || "N/A"}</span>
                )}
                {readSummary.motifSize ? <span style={pillSubStyle}> ({readSummary.motifSize} bp)</span> : null}
              </span>
            </div>

            <div style={summaryPillStyle}>
              <span style={pillLabelStyle}>Reads</span>
              <span style={pillValueStyle}>
                {readSummary.total}
                <span style={pillSubStyle}>
                  {" "}(H1: {readSummary.h1} · H2: {readSummary.h2}{readSummary.unk > 0 ? ` · U: ${readSummary.unk}` : ""})
                </span>
              </span>
            </div>

            <div style={summaryPillStyle}>
              <span style={pillLabelStyle}>Strand</span>
              <span style={pillValueStyle}>
                +{readSummary.plus} / −{readSummary.minus}
              </span>
            </div>

            <div style={summaryPillStyle}>
              <span style={pillLabelStyle}>Length</span>
              <span style={pillValueStyle}>{readSummary.lenRange}</span>
            </div>

            <div style={summaryPillStyle}>
              <span style={pillLabelStyle}>Mean Meth</span>
              <span style={pillValueStyle}>{readSummary.meanMeth}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Tabs + Read Picker */}
      <div style={{ width: "100%", display: "flex", justifyContent: "center" }}>
        <div style={{ width: `${BASE_WIDTH - 90}px`, marginLeft: "-12.5em", display: "flex", justifyContent: "space-between", alignItems: "flex-end", borderBottom: "0.125em solid #328547" }}>
          <div style={{ display: "flex" }}>
            <button onClick={() => setViewMode("decomposition")} style={viewMode === "decomposition" ? activeTabStyle : inactiveTabStyle}>
              Decomposition
            </button>
            <button onClick={() => setViewMode("methylation")} style={viewMode === "methylation" ? activeTabStyle : inactiveTabStyle}>
              Methylation
            </button>
            <button onClick={() => setViewMode("overview")} style={viewMode === "overview" ? activeTabStyle : inactiveTabStyle}>
              Overview
            </button>
          </div>
          <div style={{ paddingBottom: "0.25em" }}>
            <SamplePicker
              label="Reads"
              availableSamples={availableReads}
              selectedIndices={selectedReadIndices}
              onSelectionChange={(indices) => {
                setSelectedReadIndices(indices);
                setCurrentPage(1);
              }}
              baseFontSize={currentFontSize}
            />
          </div>
        </div>
      </div>

      {/* Main Plot + Legend */}
      <div style={{ display: "flex", width: "100%", maxWidth: "87.5em", margin: "1.25em auto 0", justifyContent: "center", gap: "1.5em", overflow: "visible" }}>
        <div ref={visualizerRef} style={{ position: "relative", width: `${BASE_WIDTH}px`, border: "0.0625em solid #eee", borderRadius: "0.625em", background: "#fff", flexShrink: 0 }}>
          <div style={{
            padding: "0.55em 1em",
            fontSize: `${currentFontSize - 1}px`,
            color: "#334155",
            borderBottom: "1px solid #f1f5f9",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "0.75em"
          }}>
            <span style={{ color: "#64748b", fontWeight: "600" }}>Read-wise Mode</span>

            {viewMode !== "overview" && (
              <div
                ref={headerLegendRef} // <-- add this
                style={{ display: "flex", alignItems: "center", gap: "1.1em", flexWrap: "wrap" }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "0.55em" }}>
                  <span style={{ color: "#64748b", fontWeight: "600" }}>Strand:</span>
                  <span style={legendItemStyle}><span style={{ ...legendSwatchStyle, background: "#008080" }} />+</span>
                  <span style={legendItemStyle}><span style={{ ...legendSwatchStyle, background: "#ff8c00" }} />−</span>
                </div>

                <span style={{ width: "1px", height: "0.9em", background: "#cbd5e1" }} />

                <div style={{ display: "flex", alignItems: "center", gap: "0.55em" }}>
                  <span style={{ color: "#64748b", fontWeight: "600" }}>Haplotype:</span>
                  <span style={legendItemStyle}><span style={{ ...legendSwatchStyle, background: "#4b0082" }} />H1</span>
                  <span style={legendItemStyle}><span style={{ ...legendSwatchStyle, background: "#b39ddb" }} />H2</span>
                  <span style={legendItemStyle}><span style={{ ...legendSwatchStyle, background: "#808080" }} />unknown</span>
                </div>
              </div>
            )}
          </div>
          {viewMode === "overview" ? (
            <VisualizerCanvas
                data={row}
                viewMode="overview"
                tagViewMode="sample"
                selectedSamples={selectedReadIndices.map((idx) => availableReads[idx])}
                availableSamples={availableReads}
                loading={locusLoading}
                totalSvgWidth={totalSvgWidth}
                scaleX={scaleX}
                getMethylationColor={getMethylationColor}
                colorMap={colorMap}
                fullLen={alleleMax}
                margins={{ left: DYNAMIC_LEFT_MARGIN, right: RIGHT_MARGIN }}
                hoverX={hoverX}
                onHoverX={setHoverX}
                baseFontSize={currentFontSize}
                currentFont={settings.font}
            />
            ) : (
            <ReadWiseCanvas
                data={row}
                viewMode={viewMode}
                selectedReads={
                  exportAllReads
                    ? selectedReadIndices.map((idx) => availableReads[idx])
                    : paginatedIndices.map((idx) => availableReads[idx])
                }
                totalSvgWidth={BASE_WIDTH}
                colorMap={colorMap}
                getMethylationColor={getMethylationColor}
                loading={locusLoading}
                baseFontSize={currentFontSize}
                currentFont={settings.font}
                zoomFactor={zoomFactor}
            />
            )}
        </div>

        <div ref={legendRef} style={{ flexShrink: 0, width: "max-content", visibility: viewMode === "overview" ? "hidden" : "visible" }}>
          <Legend
            colorMap={visibleColorMap}
            refMotif={row?.Motif}
            methPalette={settings.methPalette}
            hasDecomposition={viewMode === "decomposition"}
            showMethylation={viewMode === "methylation"}
            paletteSwatches={activePaletteSwatches}
            overrideColorMap={motifOverrideColors}
            onOverrideColorChange={(motif, color) =>
              setMotifOverrideColors((prev) => ({ ...prev, [motif]: color }))
            }
            hasAmbiguousMeth={false}
            baseFontSize={currentFontSize}
          />
        </div>
      </div>

      {/* Zoom + Export */}
      {viewMode !== "overview" && (
        <div style={{ width: `${BASE_WIDTH}px`, display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "0.625em", paddingBottom: "2.5em" }}>
          <ZoomControls zoomFactor={zoomFactor} setZoomFactor={setZoomFactor} />
          <DownloadManager
            visualizerRef={visualizerRef}
            legendRef={legendRef}
            metadataRef={metadataRef}
            titleRef={titleRef}
            headerLegendRef={headerLegendRef}
            viewMode={viewMode}
            chrom={row.Chrom}
            start={row.Start}
            isExporting={isExporting}
            setIsExporting={setIsExporting}
            totalReadsCount={selectedReadIndices.length}
            displayedReadsCount={paginatedIndices.length}
            onToggleExportAllReads={setExportAllReads}
          />
        </div>
      )}
    </div>
  );
}

const activeTabStyle = {
  padding: "0.5em 1em",
  background: "#328547",
  color: "#fff",
  border: "0.0625em solid #328547",
  borderBottom: "none",
  borderRadius: "0.25em 0.25em 0 0",
  cursor: "pointer",
  fontWeight: "bold"
};

const inactiveTabStyle = {
  padding: "0.5em 1em",
  background: "#eee",
  color: "#333",
  border: "0.0625em solid #999",
  borderBottom: "0.0625em solid #328547",
  borderRadius: "0.25em 0.25em 0 0",
  cursor: "pointer"
};

const paginationBtnStyle = {
  padding: "0.4em 0.85em",
  background: "#328547",
  color: "#fff",
  border: "0.0625em solid #328547",
  borderRadius: "0.375em",
  cursor: "pointer",
  fontWeight: "600"
};

const summaryPillStyle = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: "0.6em",
  background: "#ffffff",
  padding: "0.4em 0.95em",
  borderRadius: "999px",
  border: "1px solid #cbd5e1",
  color: "#1e293b",
  whiteSpace: "nowrap",
  boxShadow: "0 1px 2px rgba(0,0,0,0.04)"
};

const pillLabelStyle = {
  fontWeight: "600",
  color: "#64748b",
  flexShrink: 0
};

const pillValueStyle = {
  fontWeight: "600",
  color: "#444",
  overflow: "hidden",
  textOverflow: "ellipsis"
};

const pillSubStyle = {
  fontWeight: "800",
  color: "#64748b"
};

const legendItemStyle = {
  display: "inline-flex",
  alignItems: "center",
  gap: "0.3em",
  color: "#1e293b"
};

const legendSwatchStyle = {
  display: "inline-block",
  width: "12px",
  height: "9px",
  borderRadius: "2px"
};