import React, { useState, useMemo, useRef } from "react";
import { useLocation } from "react-router-dom";
import { useVisuaMiTRaLogic } from "../hooks/StateLogic";
import { parseDecompFromTSV } from "../utils/parseDecompInfo";
import { generateMotifColors, getCanonicalMotif, getMethylationColorFactory, getVisibleColorMap } from "../utils/colorUtils";
import HeaderSection from "./viewer/HeaderSection";
import NavigationControls from "./viewer/NavigationControls";
import VisualizerCanvas from "./viewer/VisualizerCanvas";
import ZoomControls from "./viewer/ZoomControls";
import MetadataDisplay from "./MetaData";
import ChromosomeIdeogram from "./ChromosomeIdeogram";
import SettingsPanel from "./SettingsPanel";
import Legend from "./Legend";
import SamplePicker from "./SamplePicker";
import DownloadManager from "./DownloadManager";
import CutoffModal from "./CutoffModal";
import { reevaluateLocusSamples } from "../utils/pathogenicityUtils";

const safeJson = (s) => {
  if (!s) return null;
  try { return JSON.parse(s.replace(/'/g, '"')); } catch { return null; }
};

export default function Viewer() {
  const location = useLocation();
  const { vcfFile, tbiFile } = location.state || {};
  const { allSamples, initialIndices } = location.state || {};

  const [showSettings, setShowSettings] = useState(false);
  const [viewMode, setViewMode] = useState(() =>
    initialIndices && initialIndices.length > 1 ? "overview" : "decomposition"
  );
  const [tagViewMode, setTagViewMode] = useState("sample");
  const [zoomFactor, setZoomFactor] = useState(1);
  const [settings, setSettings] = useState({
    palette: "Observable10", font: "Arial, sans-serif", theme: "light", methPalette: "Viridis", baseFontSize: 15
  });
  const [isDropDownOpen, setIsDropDownOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isCutoffModalOpen, setIsCutoffModalOpen] = useState(false);

  const visualizerRef = useRef(null);
  const legendRef = useRef(null);
  const metadataRef = useRef(null);
  const titleRef = useRef(null);
  const headerLegendRef = useRef(null);

  const activePaletteSwatches = useMemo(() => {
    const paletteMap = {
      Tableau10: ["#4e79a7", "#f28e2c", "#e15759", "#76b7b2", "#59a14f", "#edc949", "#af7aa1", "#ff9da7", "#9c755f", "#bab0ab"],
      Observable10: ["#1f77b4", "#ff7f0e", "#2ca02c", "#d62728", "#9467bd", "#8c564b", "#e377c2", "#7f7f7f", "#bcbd22", "#17becf"],
      Set1: ["#e41a1c", "#377eb8", "#4daf4a", "#984ea3", "#ff7f00", "#ffff33", "#a65628", "#f781bf", "#999999"],
      Set2: ["#66c2a5", "#fc8d62", "#8da0cb", "#e78ac3", "#a6d854", "#ffd92f", "#e5c494", "#b3b3b3"],
      Set3: ["#8dd3c7", "#ffffb3", "#bebada", "#fb8072", "#80b1d3", "#fdb462", "#b3de69", "#fccde5", "#bc80bd", "#ccebc5", "#ffed6f"],
      Paired: ["#a6cee3", "#1f78b4", "#b2df8a", "#33a02c", "#fb9a99", "#e31a1c", "#fdbf6f", "#ff7f00", "#cab2d6", "#6a3d9a", "#ffff99", "#b15928"],
      Dark2: ["#1b9e77", "#d95f02", "#7570b3", "#e7298a", "#66a61e", "#e6ab02", "#a6761d", "#666666"],
      Accent: ["#7fc97f", "#beaed4", "#fdc086", "#ffff99", "#386cb0", "#f0027f", "#bf5b17", "#666666"],
      Pastel1: ["#fbb4ae", "#b3cde3", "#ccebc5", "#decbe4", "#fed9a6", "#ffffcc", "#e5d8bd", "#fddaec", "#f2f2f2"],
      Pastel2: ["#b3e2cd", "#f4cae4", "#cbd5e8", "#fdcdac", "#cbd5e8", "#e6f5c9", "#fff2ae", "#f1e2cc"]
    };
    return paletteMap[settings.palette] || paletteMap["Observable10"];
  }, [settings.palette]);

  const [motifOverrideColors, setMotifOverrideColors] = useState({});

  const handleOverrideColorChange = (motif, newColor) => {
    setMotifOverrideColors(prev => ({
      ...prev,
      [motif]: newColor
    }));
  };
  // State for custom motif rules
  const [customMotifCutoffs, setCustomMotifCutoffs] = useState({});
  const METADATA_STORAGE_KEY = "visuamitra_sample_metadata";

  // Persistent Custom Sample Metadata (retained across loci and page refreshes until cleared)
  const [sampleMetadataState, setSampleMetadataState] = useState(() => {
    try {
      const saved = sessionStorage.getItem(METADATA_STORAGE_KEY);
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.warn("Failed to restore sample metadata:", e);
    }
    return {
      metadataMap: {},
      availableCategories: [],
      selectedCategory: "AlleleType",
      fileName: ""
    };
  });

  React.useEffect(() => {
    try {
      sessionStorage.setItem(METADATA_STORAGE_KEY, JSON.stringify(sampleMetadataState));
    } catch (e) {
      console.warn("Failed to save sample metadata:", e);
    }
  }, [sampleMetadataState]);

  const handleClearSampleMetadata = () => {
    sessionStorage.removeItem(METADATA_STORAGE_KEY);
    setSampleMetadataState({
      metadataMap: {},
      availableCategories: [],
      selectedCategory: "AlleleType",
      fileName: ""
    });
  };

  const {
    loading, error, setError, pages, currentPageIndex, selectedIdx, hasNext,
    chr, setChr, start, setStart, endPos, setEndPos, availableChroms = [],
    setSelectedIdx, applyRegionFilter, goNext, goPrev, methThreshold, customCutoffs, updateCutoffs, resetCutoffs, defaultCutoffs,
    availableSamples = [],
    selectedSampleIndices = [],
    setSelectedSampleIndices,
    paginatedIndices, currentPage, setCurrentPage, setCurrentPageIndex, totalPages,
    hoverX, setHoverX,
    isMetadataExpanded, toggleMetadataExpansion,
    refGenome, expectedMotifOverrideColor, setExpectedMotifOverrideColor
  } = useVisuaMiTRaLogic(vcfFile, tbiFile, location.state, viewMode);

  const allLoadedRows = useMemo(() => {
    if (!pages) return [];
    return pages.flat().filter(Boolean);
  }, [pages]);

  const globalSelectedIdx = useMemo(() => {
    let offset = 0;
    for (let i = 0; i < currentPageIndex; i++) {
      if (pages[i] && Array.isArray(pages[i])){
        offset += (pages[i] || []).length;
      }
    }
    return offset + selectedIdx;
  }, [pages, currentPageIndex, selectedIdx]);
  
  const currentRows = pages[currentPageIndex] || [];
  const rawRow = currentRows[selectedIdx] || {};

  // 2. Wrap rawRow in dynamic re-evaluation
  const row = useMemo(() => {
    if (!rawRow || !rawRow.Chrom) return rawRow;

    // Re-evaluates sample/allele pathogenicity tags dynamically on custom rule changes
    return reevaluateLocusSamples(rawRow, customCutoffs, customMotifCutoffs, defaultCutoffs);
  }, [rawRow, customCutoffs, customMotifCutoffs, defaultCutoffs]);

  React.useEffect(() => {
    if (row.Chrom) {
      setZoomFactor(1); 
    }
  }, [row.Chrom, row.Start, row.End, selectedIdx]);

  const colorMap = useMemo(() => {
    if (!row || !row.Chrom) return {};

    const allMotifs = new Set();
    const canonicalRef = row.Motif ? getCanonicalMotif(row.Motif, row.Motif) : "";
    if (canonicalRef) allMotifs.add(canonicalRef);

    // Scan all loaded pages/loci matching current genomic coordinates
    pages.forEach((page) => {
      if (!Array.isArray(page)) return;
      page.forEach((locusRow) => {
        if (
          !locusRow ||
          locusRow.Chrom !== row.Chrom ||
          locusRow.Start !== row.Start ||
          locusRow.End !== row.End ||
          !locusRow.samples
        ) return;

        Object.values(locusRow.samples).forEach((sample) => {
          if (!sample || typeof sample === "string" || !sample.parsedDecomp) return;
          sample.parsedDecomp.forEach((track) => {
            if (track && Array.isArray(track.motifs)) {
              track.motifs.forEach((motif, i) => {
                if (motif && track.copies && track.copies[i] > 0) {
                  const raw = motif.trim().toUpperCase();
                  if (!raw.includes("N_REPETITIVE") && !raw.includes("FLANK")) {
                    const canon = getCanonicalMotif(raw, row.Motif?.toUpperCase());
                    if (canon) allMotifs.add(canon);
                  }
                }
              });
            }
          });
        });
      });
    });

    const generatedMap = generateMotifColors(Array.from(allMotifs), settings.palette, row.Motif);

    Object.entries(motifOverrideColors).forEach(([motif, overrideColor]) => {
      if (overrideColor) {
        generatedMap[motif] = overrideColor;
      }
    });

    return generatedMap;
  }, [row.Chrom, row.Start, row.End, row.Motif, pages, settings.palette, motifOverrideColors]);

  const visibleColorMap = useMemo(() => {
    return getVisibleColorMap(row, paginatedIndices, availableSamples, colorMap);
  }, [row, paginatedIndices, availableSamples, colorMap]);

  const getMethylationColor = useMemo(() => 
    getMethylationColorFactory(settings.methPalette), 
    [settings.methPalette]
  );

  const currentFontSize = settings.baseFontSize || 13;

  const alleleMax = useMemo(() => {
    let m = row.maxAlleleLen || 0;
    if (row.samples && availableSamples.length > 0) {
      selectedSampleIndices.forEach(idx => {
        const sampleName = availableSamples[idx];
        const s = row.samples[sampleName];
        if (s?.parsedDecomp) {
          s.parsedDecomp.forEach(track => {
            if (track?.lengths) {
              const sum = track.lengths.reduce((a, b) => a + b, 0);
              m = Math.max(m, sum);
            }
          });
        }
      });
    }
    if (row.refTrack?.lengths) {
      const refSum = row.refTrack.lengths.reduce((a, b) => a + b, 0);
      m = Math.max(m, refSum);
    }
    return m || 100; 
  }, [row, selectedSampleIndices, availableSamples]);

  // Extract all unique repeat motifs present in the active locus/legend
  const allAvailableMotifs = useMemo(() => {
    if (!row || !row.Chrom) return [];
    const motifSet = new Set();

    if (row.Motif && row.Motif !== "NA") {
      motifSet.add(row.Motif.toUpperCase());
    }

    if (row.samples) {
      Object.values(row.samples).forEach((sample) => {
        if (sample && typeof sample === "object" && Array.isArray(sample.parsedDecomp)) {
          sample.parsedDecomp.forEach((track) => {
            if (track && Array.isArray(track.motifs)) {
              track.motifs.forEach((m) => {
                if (m && !m.includes("N_REPETITIVE") && !m.includes("FLANK")) {
                  motifSet.add(m.trim().toUpperCase());
                }
              });
            }
          });
        }
      });
    }

    return Array.from(motifSet).sort();
  }, [row]);

  // DYNAMIC MEASUREMENT METRICS
  const RIGHT_MARGIN = 30;
  const BASE_WIDTH = 1200;

  const isWideFont = settings.font.toLowerCase().includes("mono") || settings.font.toLowerCase().includes("courier");
  const estimatedCharWidth = isWideFont ? currentFontSize * 0.75 : currentFontSize * 0.6;
  const DYNAMIC_LEFT_MARGIN = Math.max(140, estimatedCharWidth * 9); 

  const drawWidth = (BASE_WIDTH - DYNAMIC_LEFT_MARGIN - RIGHT_MARGIN) * zoomFactor;
  const totalSvgWidth = drawWidth + DYNAMIC_LEFT_MARGIN + RIGHT_MARGIN;

  // Single global mapping instance used across the component hierarchy
  const scaleX = (v) => DYNAMIC_LEFT_MARGIN + (v / alleleMax) * drawWidth;

  const isSingleSample = selectedSampleIndices.length === 1;
  const effectiveViewMode = (isSingleSample && viewMode !== "overview") ? "combined" : viewMode;

  if (!vcfFile) return <div style={{ padding: "3.125em" }}>No VCF file provided. Please go back to home.</div>;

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

      <HeaderSection 
        chr={chr} setChr={setChr} start={start} setStart={setStart} endPos={endPos} setEndPos={setEndPos}
        onApply={applyRegionFilter} loading={loading} error={error} setError={setError} rows={allLoadedRows}
        availableChroms={availableChroms}
      />

      <div
        style={{
          position: "sticky",
          top: 0,
          zIndex: 50,
          width: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          padding: "0.5em 0",
          marginTop: "-0.625em",
          background: settings.theme === "dark" ? "#111" : "#fafafa",
          borderBottom: "1px solid rgba(0, 0, 0, 0.08)",
          boxShadow: "0 2px 6px rgba(0, 0, 0, 0.04)"
        }}
      >
        <NavigationControls 
          onPrev={goPrev} onNext={goNext} hasNext={hasNext} rows={allLoadedRows} selectedIdx={globalSelectedIdx} baseFontSize={currentFontSize}
          onSelect={(globalIdx) => {
            let count = 0;
            for (let i = 0; i < pages.length; i++) {
              const currentPageArr = pages[i];
              if (!currentPageArr) continue;
              const pageLen = pages[i].length;
              if (globalIdx < count + pageLen) {
                setCurrentPageIndex(i);
                setSelectedIdx(globalIdx - count); 
                return;
              }
              count += pageLen;
            }
          }} 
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
          <div
            style={{
              width: "100%",
              marginTop: "0.5em",
              display: "flex",
              justifyContent: "center",
              alignItems: "center",
              gap: "0.75em",
              fontSize: "0.9em",
              color: settings.theme === "dark" ? "#e2e8f0" : "#475569",
              boxSizing: "border-box"
            }}
          >
            {/* Clear Context Label with Vertical Divider */}
            <span
              style={{
                fontSize: "0.85em",
                fontWeight: "700",
                letterSpacing: "0.05em",
                textTransform: "uppercase",
                color: settings.theme === "dark" ? "#94a3b8" : "#64748b",
                paddingRight: "0.65em",
                borderRight: `1px solid ${settings.theme === "dark" ? "#334155" : "#cbd5e1"}`
              }}
            >
              Samples
            </span>

            <button
              disabled={currentPage === 1}
              onClick={() => setCurrentPage(p => p - 1)}
              style={{
                ...paginationButtonStyle,
                opacity: currentPage === 1 ? 0.45 : 1,
                cursor: currentPage === 1 ? "not-allowed" : "pointer"
              }}
            >
              ← Prev 10
            </button>

            <span style={{ fontWeight: "600", color: settings.theme === "dark" ? "#f1f5f9" : "#1e293b" }}>
              Page {currentPage} of {totalPages}{" "}
              <span style={{ color: settings.theme === "dark" ? "#94a3b8" : "#64748b", fontWeight: "400" }}>
                ({selectedSampleIndices.length} total)
              </span>
            </span>

            <button
              disabled={currentPage === totalPages}
              onClick={() => setCurrentPage(p => p + 1)}
              style={{
                ...paginationButtonStyle,
                opacity: currentPage === totalPages ? 0.45 : 1,
                cursor: currentPage === totalPages ? "not-allowed" : "pointer"
              }}
            >
              Next 10 →
            </button>
          </div>
        )}
      </div>

      <div style={{ marginTop: "-1.875em", marginBottom: "4.125em", position: "relative" }}>
        {row.Chrom && (
          <ChromosomeIdeogram chr={row.Chrom} start={Number(row.Start)} end={Number(row.End)} refGenome={refGenome} height={80} chrHeight={900} chrWidth={20} />
        )}
      </div>

      <div style={{ width: "100%", display: "flex", justifyContent: "center" }}>
        <div ref={metadataRef} style={{ width: `68em`, display: "flex", flexDirection: "column", alignItems: "center", marginRight: "16em",marginBottom: "1.25em", boxSizing: "border-box" }}>
          <MetadataDisplay titleRef={titleRef} row={row} selectedIndices={paginatedIndices} availableSamples={availableSamples} isExpanded={isMetadataExpanded} onToggle={toggleMetadataExpansion} forceExpand={isExporting} baseFontSize={currentFontSize} />
        </div>
      </div>
      
      <div style={{ width: "100%", display: "flex", justifyContent: "center" }}>
        <div style={{ width: `${BASE_WIDTH - 90}px`, marginBottom: "-1.25em", paddingTop: "-1.25em", marginLeft: "-12.5em", display: "flex", flexDirection: "column" }}>
          <div style={controlsContainerStyle}>
            
            <div className="tab-buttons" style={{ display: "flex" }}>
              {isSingleSample ? (
                <button 
                  onClick={() => setViewMode("decomposition")} 
                  style={{ ...(viewMode !== "overview" ? activeTabStyle : inactiveTabStyle), fontSize: "inherit" }}
                >
                  Combined View
                </button>
              ) : (
                <>
                  <button onClick={() => setViewMode("decomposition")} style={{ ...(viewMode === "decomposition" ? activeTabStyle : inactiveTabStyle), fontSize: "inherit" }}>
                    Decomposition
                  </button>
                  <button onClick={() => setViewMode("methylation")} style={{ ...(viewMode === "methylation" ? activeTabStyle : inactiveTabStyle), fontSize: "inherit" }}>
                    Methylation
                  </button>
                </>
              )}
              <button onClick={() => setViewMode("overview")} style={{ ...(viewMode === "overview" ? activeTabStyle : inactiveTabStyle), fontSize: "inherit" }}>
                Overview 
              </button>
              {/* TOGGLE BUTTON FOR SAMPLE VS ALLELE TAGS 
              {viewMode !== "overview" && (
                <button
                  onClick={() => setTagViewMode(prev => prev === "sample" ? "allele" : "sample")}
                  style={toggleButtonStyle}
                >
                  Tags: {tagViewMode === "sample" ? "Sample-Level" : "Allele-Level"}
                </button>
              )}*/}
            </div>

            <div style={{ paddingBottom: "0.25em" }}> 
              <SamplePicker 
                availableSamples={availableSamples} 
                selectedIndices={selectedSampleIndices} 
                onSelectionChange={setSelectedSampleIndices} 
                baseFontSize={currentFontSize} 
              />
            </div>

          </div>
        </div>
      </div>

      <div style={{ display: "flex", width: "100%", overflowX: "auto", maxWidth: "87.5em", margin: "0 auto", justifyContent: "center", gap: "1.5em", marginTop: "1.25em", overflow: "visible" }}>
        
        <div ref={visualizerRef} style={{ position: "relative", width: `${BASE_WIDTH}px`, border: "0.0625em solid #eee", borderRadius: "0.625em", background: "#fff", flexShrink: 0 }}>
          {viewMode !== "overview" && (
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "0.5em 1.25em",
                padding: `0.75em ${RIGHT_MARGIN}px ${effectiveViewMode === "combined" ? "1.1em" : "0"} 14px`,
                background: "#fff",
                fontSize: `${currentFontSize}px`
              }}
            >
              {/* Left: Tags Toggle Button */}
              <button
                onClick={() => setTagViewMode(prev => prev === "sample" ? "allele" : "sample")}
                style={{
                  padding: "0.3em 0.75em",
                  fontSize: "0.9em",
                  fontWeight: "600",
                  borderRadius: "0.375em",
                  border: "1px solid #cbd5e1",
                  background: "#f8fafc",
                  color: "#334155",
                  cursor: "pointer",
                  whiteSpace: "nowrap"
                }}
              >
                Tags: {tagViewMode === "sample" ? "Sample-Level" : "Allele-Level"}
              </button>

              {/* Right: Auto-wrapping Pathogenicity Legend */}
              <div
                ref={headerLegendRef}
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  gap: "0.4em 1.1em",
                  fontSize: "0.9em",
                  color: "#475569",
                  marginLeft: "auto"
                }}
              >
                <span style={{ fontWeight: "700", color: "#1e293b", whiteSpace: "nowrap" }}>
                  {tagViewMode === "sample" ? "Sample:" : "Allele:"}
                </span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: "0.35em", whiteSpace: "nowrap" }}>
                  <span style={{ width: "0.6em", height: "0.6em", borderRadius: "50%", background: "#22c55e", display: "inline-block" }} />
                  Benign
                </span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: "0.35em", whiteSpace: "nowrap" }}>
                  <span style={{ width: "0.6em", height: "0.6em", borderRadius: "50%", background: "#eab308", display: "inline-block" }} />
                  Intermediate
                </span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: "0.35em", whiteSpace: "nowrap" }}>
                  <span style={{ width: "0.6em", height: "0.6em", borderRadius: "50%", background: "#ef4444", display: "inline-block" }} />
                  Pathogenic
                </span>
              </div>
            </div>
          )}

          <VisualizerCanvas 
            key={`${row?.Chrom}-${row?.Start}-${JSON.stringify(customMotifCutoffs)}-${JSON.stringify(customCutoffs)}`}
            data={viewMode === "overview" && !row?.overviewLoaded ? {} : row}
            viewMode={effectiveViewMode}
            tagViewMode={tagViewMode}
            selectedSamples={
              viewMode === "overview" 
                ? selectedSampleIndices.map(idx => availableSamples[idx]) 
                : paginatedIndices.map(idx => availableSamples[idx])
            }
            availableSamples={availableSamples}
            sampleMetadataState={sampleMetadataState}
            setSampleMetadataState={setSampleMetadataState}
            onClearSampleMetadata={handleClearSampleMetadata}
            loading={loading || (viewMode === "overview" && Boolean(row?.Chrom) && !row?.overviewLoaded)}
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
        </div>

        <div style={{ flexShrink: 0, width: viewMode === "overview" ? "220px" : "max-content", display: "flex", flexDirection: "column", gap: "0.75em", visibility: viewMode === "overview" ? "hidden" : "visible", pointerEvents: viewMode === "overview" ? "none" : "auto" }}>
   
          <button
            onClick={() => setIsCutoffModalOpen(true)}
            style={{
              width: "100%",
              padding: "0.5em 0.8em",
              background: "#328547",
              color: "#ffffff",
              border: "0.0625em solid #328547",
              borderRadius: "0.375em",
              cursor: "pointer",
              fontWeight: "700",
              fontSize: `${currentFontSize}px`,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "0.4em",
              boxShadow: "0 0.0625em 0.125em rgba(0,0,0,0.05)",
              transition: "all 0.15s ease-in-out"
            }}
          >
            ⚙ Edit Pathogenicity Cutoffs
          </button>

          {/* LEGEND SECTION */}
          <div ref={legendRef}>
            <Legend 
              colorMap={visibleColorMap} 
              refMotif={row?.Motif}
              methPalette={settings.methPalette} 
              hasDecomposition={viewMode === "decomposition" || isSingleSample} 
              showMethylation={viewMode === "methylation" || isSingleSample}
              paletteSwatches={activePaletteSwatches}
              overrideColorMap={motifOverrideColors}
              onOverrideColorChange={handleOverrideColorChange}
              hasAmbiguousMeth={
                selectedSampleIndices.some(idx => {
                  const sampleName = availableSamples[idx];
                  return row.samples?.[availableSamples[idx]]?.Meth_tag?.includes("-1");
                })
              }
              methThreshold={methThreshold}
              customCutoff={customCutoffs}         
              onCutoffChange={updateCutoffs}
              baseFontSize={currentFontSize}
            />
          </div>
        </div>

      </div>
      
      {viewMode !== "overview" && (
        <div style={{ width: "100%", display: "flex", justifyContent: "center", marginTop: "0.625em", paddingBottom: "2.5em" }}>
          <div style={{ width: `${BASE_WIDTH}px`, display: "flex", justifyContent: "space-between", alignItems: "center", boxSizing: "border-box" }}>
            <ZoomControls zoomFactor={zoomFactor} setZoomFactor={setZoomFactor} />
            <DownloadManager visualizerRef={visualizerRef} legendRef={legendRef} metadataRef={metadataRef} titleRef={titleRef} headerLegendRef={headerLegendRef}
                             viewMode={viewMode} chrom={row.Chrom} start={row.Start} isExporting={isExporting} setIsExporting={setIsExporting} />
          </div>
        </div>
      )}
      {/* CUTOFF MODAL DIALOG */}
      <CutoffModal
        key={`${row?.Chrom}-${row?.Start}-${row?.End}`}
        isOpen={isCutoffModalOpen}
        onClose={() => setIsCutoffModalOpen(false)}
        cutoffs={customCutoffs}
        defaultCutoffs={defaultCutoffs}
        geneName={row?.Gene || row?.LocusID || row?.ID || ""}
        motif={row?.Motif}
        pathogenicMotifsList={defaultCutoffs?.pathogenicMotifs || [row?.Motif].filter(Boolean)}
        allAvailableMotifs={allAvailableMotifs} // <-- POPULATES THE DROPDOWN
        customMotifCutoffs={customMotifCutoffs}
        onApply={(payload) => {
          if (payload.mainCutoffs) {
            updateCutoffs(payload.mainCutoffs);
          }
          if (payload.customMotifCutoffs) {
            setCustomMotifCutoffs(payload.customMotifCutoffs);
          }
        }}
        onRestore={() => {
          resetCutoffs();
          setCustomMotifCutoffs({});
        }}
        baseFontSize={currentFontSize}
      />
    </div>
  );
}

const activeTabStyle = { 
  padding: "0.5em 1em", 
  background: "#328547", 
  color: "#fff", 
  borderTop: "0.0625em solid #328547",
  borderLeft: "0.0625em solid #328547",
  borderRight: "0.0625em solid #328547",
  borderBottom: "none", 
  borderRadius: "0.25em 0.25em 0 0", 
  cursor: "pointer", 
  fontWeight: "bold" 
};

const inactiveTabStyle = { 
  padding: "0.5em 1em", 
  background: "#eee", 
  color: "#333", 
  borderTop: "0.0625em solid #999",
  borderLeft: "0.0625em solid #999",
  borderRight: "0.0625em solid #999",
  borderBottom: "0.0625em solid #328547", 
  borderRadius: "0.25em 0.25em 0 0", 
  cursor: "pointer", 
  transition: "background 0.2s" 
};

const controlsContainerStyle = { 
  display: "flex", 
  justifyContent: "space-between", 
  alignItems: "flex-end", 
  width: "100%", 
  marginTop: "1.25em", 
  borderBottom: "0.125em solid #328547" 
};

const paginationStyle = { 
  display: "flex", 
  justifyContent: "center", 
  alignItems: "center", 
  gap: "1.25em", 
  marginBottom: "0.9375em", 
  fontSize: "0.8125em", 
  color: "#555" 
};

const paginationButtonStyle = {
  padding: "0.4em 0.85em",
  background: "#328547",
  color: "#ffffff",
  border: "0.0625em solid #328547",
  borderRadius: "0.375em",
  cursor: "pointer",
  fontSize: "inherit",
  fontWeight: "600",
  transition: "all 0.15s ease-in-out",
  boxShadow: "0 0.0625em 0.125em rgba(0,0,0,0.05)"
};

const toggleButtonStyle = {
  marginLeft: "0.75em",
  padding: "0.4em 0.8em",
  background: "#f0f4f8",
  color: "#1e293b",
  border: "0.0625em solid #cbd5e1",
  borderRadius: "0.25em",
  cursor: "pointer",
  fontWeight: "600",
  fontSize: "inherit"
};