import React, { useState, useMemo, useRef } from "react";
import { useFloating, useHover, useFocus, useDismiss, useRole, useInteractions, offset, flip, shift } from "@floating-ui/react";

import OverviewControlBar from "./OverviewControlBar";
import OverviewLegend from "./OverviewLegend";
import OverviewScatterPlot from "./OverviewScatterPlot";
import OverviewTooltip from "./OverviewTooltip";
import OverviewWaterfallPlot from "./OverviewWaterfallPlot";
import { compileOverviewData } from "./utils/compileOverviewData";
import { parseSampleMetadataText } from "./utils/parseMetadataFile";
import { getGroupColor } from "./utils/overviewColorUtils";

export default function OverviewDashboard({ data, selectedSamples = [], availableSamples = [], baseFontSize = 13,
                                          sampleMetadataState, setSampleMetadataState, onClearSampleMetadata })
 {
  const row = data;

  // Fallback local state if props aren't passed, otherwise use lifted Viewer state
  const [localMetaState, setLocalMetaState] = useState({
    metadataMap: {},
    availableCategories: [],
    selectedCategory: "AlleleType",
    fileName: ""
  });

  const metaState = sampleMetadataState || localMetaState;
  const updateMetaState = setSampleMetadataState || setLocalMetaState;

  const { metadataMap, availableCategories, selectedCategory, fileName } = metaState;

  const hasReadWiseTags = useMemo(() => {
    const first = row?.samples && Object.values(row.samples)[0];
    return Boolean(first && (first.Haplotag !== undefined || first.Strand !== undefined));
  }, [row]);

  const effectiveSelectedCategory = useMemo(() => {
    if (hasReadWiseTags && selectedCategory !== "Haplotype" && selectedCategory !== "Strand") {
      return "Haplotype";
    }
    return selectedCategory;
  }, [hasReadWiseTags, selectedCategory]);

  const effectiveCategories = useMemo(() => {
    if (hasReadWiseTags) {
      return ["Haplotype", "Strand"];
    }
    return availableCategories;
  }, [availableCategories, hasReadWiseTags]);

  const setSelectedCategory = (cat) => {
    updateMetaState((prev) => ({ ...prev, selectedCategory: cat }));
  };

  const fileInputRef = useRef(null);

  // Floating UI Tooltip State
  const [isOpen, setIsOpen] = useState(false);
  const [activePt, setActivePt] = useState(null);

  const { refs, floatingStyles, context } = useFloating({
    open: isOpen,
    onOpenChange: setIsOpen,
    middleware: [offset(10), flip(), shift({ padding: 10 })],
    placement: "top"
  });

  const hover = useHover(context, { restMs: 0, delay: { open: 0, close: 0 } });
  const focus = useFocus(context);
  const dismiss = useDismiss(context);
  const role = useRole(context, { role: "tooltip" });

  const { getFloatingProps } = useInteractions([hover, focus, dismiss, role]);

  // Point hover with virtual cursor reference
  const handlePointHover = (e, pt) => {
    const clientX = e.clientX;
    const clientY = e.clientY;

    refs.setPositionReference({
      getBoundingClientRect() {
        return {
          width: 0,
          height: 0,
          x: clientX,
          y: clientY,
          top: clientY,
          left: clientX,
          right: clientX,
          bottom: clientY
        };
      }
    });

    setActivePt(pt);
    setIsOpen(true);
  };

  const handlePointLeave = () => {
    setIsOpen(false);
  };

  // Font size multipliers
  const rootFontSizeRem = `${(baseFontSize / 16).toFixed(4)}rem`;
  const subTitleFontSizeEm = `${((baseFontSize + 2) / baseFontSize).toFixed(4)}em`;
  const legendFontSizeEm = `${((baseFontSize - 1) / baseFontSize).toFixed(4)}em`;
  const metaFontSizeEm = `${((baseFontSize - 2) / baseFontSize).toFixed(4)}em`;
  const tickFontSizeEm = `${((baseFontSize - 3) / baseFontSize).toFixed(4)}em`;

  const handleFileUpload = (e) => {
  const file = e.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = (event) => {
    try {
      const parsed = parseSampleMetadataText(
        event.target.result,
        file.name,
        availableSamples,
        row?.samples
      );
      updateMetaState(parsed);
      if (fileInputRef.current) fileInputRef.current.value = "";
    } catch (err) {
      alert(err.message);
    }
  };
  reader.readAsText(file);
};

  const handleRemoveMetadata = () => {
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
    if (onClearSampleMetadata) {
      onClearSampleMetadata();
    } else {
      updateMetaState({
        metadataMap: {},
        availableCategories: [],
        selectedCategory: "AlleleType",
        fileName: ""
      });
    }
  };

  // separate usememo for data transformation
  const {
    scatterPoints,
    lpmScatterPoints,
    waterfallBars: rawWaterfallBars,
    discoveredMotif
  } = useMemo(
    () =>
      compileOverviewData({
        row,
        selectedSamples,
        availableSamples,
        metadataMap,
        selectedCategory: effectiveSelectedCategory
      }),
    [row, selectedSamples, availableSamples, metadataMap, effectiveSelectedCategory]
  );

  // In read-wise mode, each read only has 1 allele — drop empty "Allele 2" (0 bp) placeholder slots
  const waterfallBars = useMemo(() => {
    if (!hasReadWiseTags) return rawWaterfallBars;
    return rawWaterfallBars.filter(
      (b) => !b.isMissing && Number(b.rawAlleleLength) > 0
    );
  }, [rawWaterfallBars, hasReadWiseTags]);

  const activeGroupValues = useMemo(() => {
    return Array.from(
      new Set([
        ...waterfallBars.map((b) => b.groupVal),
        ...scatterPoints.map((p) => p.groupVal),
        ...lpmScatterPoints.map((p) => p.groupVal)
      ])
    ).sort();
  }, [waterfallBars, scatterPoints, lpmScatterPoints]);

  const groupColorMap = useMemo(() => {
    const map = {};
    activeGroupValues.forEach((gVal, i) => {
      if (effectiveSelectedCategory === "AlleleType") {
        map[gVal] = gVal === "Allele 1" ? "#2478d1" : "#eb1c3f";
      } else if (effectiveSelectedCategory === "Haplotype") {
        if (gVal === "H1") map[gVal] = "#4b0082";
        else if (gVal === "H2") map[gVal] = "#b39ddb";
        else map[gVal] = "#808080";
      } else if (effectiveSelectedCategory === "Strand") {
        if (gVal === "+") map[gVal] = "#008080";
        else if (gVal === "−" || gVal === "-") map[gVal] = "#ff8c00";
        else map[gVal] = "#808080";
      } else {
        map[gVal] = getGroupColor(effectiveSelectedCategory, gVal, i);
      }
    });
    return map;
  }, [activeGroupValues, effectiveSelectedCategory]);

  if (
    !row ||
    !row.samples ||
    selectedSamples.length === 0 ||
    (scatterPoints.length === 0 && lpmScatterPoints.length === 0 && waterfallBars.length === 0)
  ) {
    return (
      <div style={{ padding: "2.5em", textAlign: "center", color: "#666", background: "#fff", borderRadius: "0.625em", fontSize: rootFontSizeRem }}>
        Lag in loading (or) No sample data compiled to generate summary plots.
      </div>
    );
  }

  const allLengths = [
    ...waterfallBars.filter((b) => !b.isMissing).map((b) => b.rawAlleleLength),
    ...scatterPoints.map((p) => p.rawAlleleLength),
    ...lpmScatterPoints.map((p) => p.rawAlleleLength)
  ];
  const maxAxisLen = allLengths.length > 0 ? Math.max(...allLengths, 50) * 1.12 : 500;

  const allLpmCounts = lpmScatterPoints.map((p) => p.rawLpmCount);
  const maxLpmAxisVal = allLpmCounts.length > 0 ? Math.max(...allLpmCounts, 5) * 1.15 : 25;

  const shortMotif =
    discoveredMotif && discoveredMotif.length > 12
      ? `${discoveredMotif.slice(0, 12)}...`
      : discoveredMotif;

  return (
    <div
      style={{
        width: "100%",
        background: "#fff",
        padding: "1.25em",
        borderRadius: "0.625em",
        border: "0.0625em solid #eee",
        boxSizing: "border-box",
        fontSize: rootFontSizeRem,
        display: "flex",
        flexDirection: "column",
        gap: "1.25em"
      }}
    >
      {/* 1. CONTROL BAR (ABOVE ALL PLOTS) */}
      <OverviewControlBar
        metadataCount={new Set(Object.values(metadataMap)).size}
        fileName={fileName}
        onRemoveMetadata={handleRemoveMetadata}
        fileInputRef={fileInputRef}
        handleFileUpload={handleFileUpload}
        selectedCategory={effectiveSelectedCategory}
        setSelectedCategory={setSelectedCategory}
        availableCategories={effectiveCategories}
        subTitleFontSizeEm={subTitleFontSizeEm}
        metaFontSizeEm={metaFontSizeEm}
        legendFontSizeEm={legendFontSizeEm}
      />

      <div
        style={{
          position: "absolute",
          top: 0,
          left: "calc(100% + 1.5em)",
          height: "100%",
          pointerEvents: "none"
        }}
      >
        <div
          style={{
            position: "sticky",
            top: "6em", 
            pointerEvents: "auto"
          }}
        >
          <OverviewLegend
            selectedCategory={effectiveSelectedCategory}
            activeGroupValues={activeGroupValues}
            groupColorMap={groupColorMap}
            legendFontSizeEm={legendFontSizeEm}
            vertical={true}
          />
        </div>
      </div>

      {/* 3. FULL-WIDTH ALLELE LENGTH WATERFALL PLOT */}
      <OverviewWaterfallPlot
        bars={waterfallBars}
        maxAxisLen={maxAxisLen}
        selectedCategory={effectiveSelectedCategory}
        groupColorMap={groupColorMap}
        activePt={activePt}
        handlePointHover={handlePointHover}
        handlePointLeave={handlePointLeave}
        metaFontSizeEm={metaFontSizeEm}
        tickFontSizeEm={tickFontSizeEm}
        legendFontSizeEm={legendFontSizeEm}
      />

      {/* 4. CHARTS GRID */}
      <div style={{ display: "flex", flexDirection: "row", gap: "1.25em", width: "100%", boxSizing: "border-box" }}>
        {/* METHYLATION SCATTER PLOT */}
        <OverviewScatterPlot
          title="Allele Length vs. Mean Methylation"
          subtitle={`Plotting ${scatterPoints.length} alleles`}
          points={scatterPoints}
          maxAxisLen={maxAxisLen}
          maxYValue={1.0}
          yValueKey="methylation"
          yAxisFormatter={(v) => `${(v * 100).toFixed(0)}%`}
          yAxisLabel="Methylation Percentage"
          groupColorMap={groupColorMap}
          activePt={activePt}
          handlePointHover={handlePointHover}
          handlePointLeave={handlePointLeave}
          metaFontSizeEm={metaFontSizeEm}
          tickFontSizeEm={tickFontSizeEm}
        />

        {/* LPM COPY NUMBER SCATTER PLOT */}
        <OverviewScatterPlot
          title="Allele Length vs. LPM's Copy Number"
          subtitle={`Motif: ${shortMotif}`}
          fullMotif={discoveredMotif}
          points={lpmScatterPoints}
          maxAxisLen={maxAxisLen}
          maxYValue={maxLpmAxisVal}
          yValueKey="lpmCount"
          yAxisFormatter={(v) => Math.round(v)}
          yAxisLabel={`LPM Copy-Number (${shortMotif})`}
          groupColorMap={groupColorMap}
          activePt={activePt}
          handlePointHover={handlePointHover}
          handlePointLeave={handlePointLeave}
          metaFontSizeEm={metaFontSizeEm}
          tickFontSizeEm={tickFontSizeEm}
        />
      </div>

      {/* 5. FLOATING TOOLTIP OVERLAY */}
      <OverviewTooltip
        isOpen={isOpen}
        activePt={activePt}
        selectedCategory={effectiveSelectedCategory}
        isReadWise={hasReadWiseTags}
        floatingRef={refs.setFloating}
        floatingStyles={floatingStyles}
        getFloatingProps={getFloatingProps}
      />
    </div>
  );
}