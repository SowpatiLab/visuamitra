import React, { useState, useMemo, useRef } from "react";
import { useFloating, useHover, useFocus, useDismiss, useRole, useInteractions, offset, flip, shift } from "@floating-ui/react";

import OverviewControlBar from "./OverviewControlBar";
import OverviewLegend from "./OverviewLegend";
import OverviewScatterPlot from "./OverviewScatterPlot";
import OverviewTooltip from "./OverviewTooltip";
import OverviewWaterfallPlot from "./OverviewWaterfallPlot";

import { getGroupColor } from "./utils/overviewColorUtils";
import {
  applyJitter,
  parseMethylationValues,
  extractMotifName,
  extractPositiveNumber,
  parseLpmValue,
  extractLpmFromDecompTrack
} from "./utils/overviewDataHelpers";

export default function OverviewDashboard({ data, selectedSamples = [], availableSamples = [], baseFontSize = 13,
                                          sampleMetadataState, setSampleMetadataState, onClearSampleMetadata }) {
 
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

  // File Upload Logic
  const handleFileUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const text = event.target.result;
        const delimiter = file.name.endsWith(".tsv") || text.includes("\t") ? "\t" : ",";
        const lines = text.split(/\r?\n/).filter((l) => l.trim() && !l.startsWith("#"));

        if (lines.length < 2) {
          alert("Uploaded file is empty or missing data rows.");
          return;
        }

        const headers = lines[0].split(delimiter).map((h) => h.trim().replace(/^"|"$/g, ""));
        const sampleIdIdx = headers.findIndex((h) =>
          ["sampleid", "sample_id", "sample", "id", "individual"].includes(h.toLowerCase())
        );

        if (sampleIdIdx === -1) {
          alert("Missing required 'SampleID' or 'Sample' header column in CSV/TSV.");
          return;
        }

        const categories = headers.filter((_, idx) => idx !== sampleIdIdx);
        const map = {};

        for (let i = 1; i < lines.length; i++) {
          const fields = lines[i].split(delimiter).map((f) => f.trim().replace(/^"|"$/g, ""));
          const sId = fields[sampleIdIdx];
          if (!sId) continue;

          const attrs = {};
          headers.forEach((h, idx) => {
            if (idx !== sampleIdIdx) {
              attrs[h] = fields[idx] || "Unassigned";
            }
          });

          map[sId] = attrs;
          map[sId.split("-")[0]] = attrs;
        }

        updateMetaState({
          metadataMap: map,
          availableCategories: categories,
          selectedCategory: categories.length > 0 ? categories[0] : "AlleleType",
          fileName: file.name
        });

        if (fileInputRef.current) {
          fileInputRef.current.value = "";
        }
      } catch (err) {
        alert(`Failed to parse metadata file: ${err.message}`);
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

  // MEMOIZE SCATTER POINTS & WATERFALL BARS (Prevents jitter recalculations on hover)
  const { scatterPoints, lpmScatterPoints, waterfallBars, discoveredMotif } = useMemo(() => {
    if (!row || !row.samples || selectedSamples.length === 0) {
      return { scatterPoints: [], lpmScatterPoints: [], waterfallBars: [], discoveredMotif: "NA" };
    }

    const points = [];
    const lpmPoints = [];
    const wfBars = [];
    let motif = row.Motif || "NA";

    const defaultAllele1Color = "#2478d1";
    const defaultAllele2Color = "#eb1c3f";

    selectedSamples.forEach((sampleIdent, idx) => {
      const fullSampleName = typeof sampleIdent === "number" ? availableSamples[sampleIdent] : sampleIdent;
      const samplePrefix = fullSampleName ? fullSampleName.split("-")[0].trim() : "";
      const displayName = samplePrefix || `Sample ${idx}`;

      const availableIdx = fullSampleName ? availableSamples.indexOf(fullSampleName) : -1;

      const sample =
        row.samples[fullSampleName] ||
        row.samples[samplePrefix] ||
        row.samples[sampleIdent] ||
        row.samples[String(sampleIdent)] ||
        (availableIdx !== -1 ? row.samples[availableIdx] || row.samples[String(availableIdx)] : null) ||
        Object.values(row.samples).find(
          (s) =>
            s &&
            (String(s.SampleID) === String(fullSampleName) ||
              String(s.SampleID || "").split("-")[0].trim() === samplePrefix ||
              (fullSampleName && s.SampleID && fullSampleName.startsWith(s.SampleID.split("-")[0])))
        );

      if (!sample) return;

      const sampleMeta = metadataMap[fullSampleName] || metadataMap[samplePrefix] || metadataMap[sample?.SampleID] || {};

      const track1Len = sample.parsedDecomp?.[0]?.lengths?.reduce((a, b) => a + (Number(b) || 0), 0) || 0;
      const track2Len = sample.parsedDecomp?.[1]?.lengths?.reduce((a, b) => a + (Number(b) || 0), 0) || 0;

      const len1 = Number(sample.alleleLen1 || track1Len || 0);
      const len2 = Number(sample.alleleLen2 || track2Len || (sample.parsedDecomp?.length > 1 ? len1 : 0));

      const hasValidLen1 = !isNaN(len1) && len1 > 0;
      const hasValidLen2 = !isNaN(len2) && len2 > 0;

      // Parse Methylation
      const rawMeth = sample.Mean_meth || sample.meanMeth;
      const hasMethData = rawMeth && rawMeth !== "NA" && rawMeth !== "." && rawMeth !== ".,." && rawMeth !== "";
      let m1 = NaN;
      let m2 = NaN;

      if (hasMethData) {
        const [rawM1, rawM2] = parseMethylationValues(rawMeth);
        m1 = rawM1 > 1.0 ? rawM1 / 100 : rawM1;
        m2 = rawM2 > 1.0 ? rawM2 / 100 : rawM2;
      }

      // Parse LPM Copy Number
      let a1LpmCount = null;
      let a2LpmCount = null;

      const directA1 = extractPositiveNumber(
        sample.lpm1 ?? sample.LPM1 ?? sample.allele1_lpm ?? sample.allele1_LPM ?? sample.a1_lpm
      );
      const directA2 = extractPositiveNumber(
        sample.lpm2 ?? sample.LPM2 ?? sample.allele2_lpm ?? sample.allele2_LPM ?? sample.a2_lpm
      );

      if (directA1 !== null || directA2 !== null) {
        a1LpmCount = directA1;
        a2LpmCount = directA2 ?? directA1;
      } else {
        const rawLpm =
          sample.lpm ??
          sample.LPM ??
          sample.LPM_counts ??
          sample.lpm_counts ??
          sample.LPM_count ??
          sample.lpm_count ??
          sample.LPM_copies ??
          sample.lpm_copies ??
          sample.motif_lpm ??
          sample.LPM_str;

        if (rawLpm !== undefined && rawLpm !== null) {
          const [parsedA1, parsedA2] = parseLpmValue(rawLpm);
          a1LpmCount = parsedA1;
          a2LpmCount = parsedA2;

          if (motif === "NA" || !motif) {
            motif = extractMotifName(String(rawLpm)) || row.Motif || "NA";
          }
        }
      }

      if (a1LpmCount === null && a2LpmCount === null && sample.parsedDecomp && Array.isArray(sample.parsedDecomp)) {
        a1LpmCount = extractLpmFromDecompTrack(sample.parsedDecomp[0]);
        a2LpmCount = extractLpmFromDecompTrack(sample.parsedDecomp[1]) ?? a1LpmCount;
      }

      // Build Waterfall Bars (both A1 and A2 slots preserved per sample; empty slot if absent)
      wfBars.push({
        id: `${fullSampleName}-a1-wf`,
        sampleId: displayName,
        fullName: fullSampleName || displayName,
        alleleType: "Allele 1",
        rawAlleleLength: hasValidLen1 ? len1 : 0,
        isMissing: !hasValidLen1,
        rawMethylation: hasValidLen1 && !isNaN(m1) ? m1 : undefined,
        rawLpmCount: hasValidLen1 && a1LpmCount !== null ? a1LpmCount : undefined,
        groupVal: selectedCategory === "AlleleType" ? "Allele 1" : (sampleMeta[selectedCategory] || "Unassigned"),
        metadata: sampleMeta
      });

      wfBars.push({
        id: `${fullSampleName}-a2-wf`,
        sampleId: displayName,
        fullName: fullSampleName || displayName,
        alleleType: "Allele 2",
        rawAlleleLength: hasValidLen2 ? len2 : 0,
        isMissing: !hasValidLen2,
        rawMethylation: hasValidLen2 && !isNaN(m2) ? m2 : undefined,
        rawLpmCount: hasValidLen2 && a2LpmCount !== null ? a2LpmCount : undefined,
        groupVal: selectedCategory === "AlleleType" ? "Allele 2" : (sampleMeta[selectedCategory] || "Unassigned"),
        metadata: sampleMeta
      });

      if (!hasValidLen1 && !hasValidLen2) return;

      // Build Methylation Scatter Points
      if (hasMethData) {
        if (hasValidLen1 && !isNaN(m1)) {
          const groupVal = selectedCategory === "AlleleType" ? "Allele 1" : (sampleMeta[selectedCategory] || "Unassigned");
          points.push({
            id: `${fullSampleName}-a1-meth`,
            sampleId: displayName,
            fullName: fullSampleName || displayName,
            alleleLength: applyJitter(len1, 0.6),
            rawAlleleLength: len1,
            methylation: applyJitter(m1, 0.012),
            rawMethylation: m1,
            alleleType: "Allele 1",
            groupVal,
            metadata: sampleMeta,
            shape: "circle",
            defaultColor: defaultAllele1Color
          });
        }

        if (hasValidLen2 && !isNaN(m2)) {
          const groupVal = selectedCategory === "AlleleType" ? "Allele 2" : (sampleMeta[selectedCategory] || "Unassigned");
          points.push({
            id: `${fullSampleName}-a2-meth`,
            sampleId: displayName,
            fullName: fullSampleName || displayName,
            alleleLength: applyJitter(len2, 0.6),
            rawAlleleLength: len2,
            methylation: applyJitter(m2, 0.012),
            rawMethylation: m2,
            alleleType: "Allele 2",
            groupVal,
            metadata: sampleMeta,
            shape: "diamond",
            defaultColor: defaultAllele2Color
          });
        }
      }

      // Build LPM Scatter Points
      if (hasValidLen1 && a1LpmCount !== null) {
        const groupVal = selectedCategory === "AlleleType" ? "Allele 1" : (sampleMeta[selectedCategory] || "Unassigned");
        lpmPoints.push({
          id: `${fullSampleName}-a1-lpm`,
          sampleId: displayName,
          fullName: fullSampleName || displayName,
          alleleLength: applyJitter(len1, 0.6),
          rawAlleleLength: len1,
          lpmCount: applyJitter(a1LpmCount, 0.22),
          rawLpmCount: a1LpmCount,
          alleleType: "Allele 1",
          groupVal,
          metadata: sampleMeta,
          shape: "circle",
          defaultColor: defaultAllele1Color
        });
      }

      if (hasValidLen2 && a2LpmCount !== null) {
        const groupVal = selectedCategory === "AlleleType" ? "Allele 2" : (sampleMeta[selectedCategory] || "Unassigned");
        lpmPoints.push({
          id: `${fullSampleName}-a2-lpm`,
          sampleId: displayName,
          fullName: fullSampleName || displayName,
          alleleLength: applyJitter(len2, 0.6),
          rawAlleleLength: len2,
          lpmCount: applyJitter(a2LpmCount, 0.22),
          rawLpmCount: a2LpmCount,
          alleleType: "Allele 2",
          groupVal,
          metadata: sampleMeta,
          shape: "diamond",
          defaultColor: defaultAllele2Color
        });
      }
    });

    // Sort waterfall bars descending by allele length; keep empty slots at the tail
    wfBars.sort((a, b) => {
      if (a.isMissing !== b.isMissing) return a.isMissing ? 1 : -1;
      if (b.rawAlleleLength !== a.rawAlleleLength) return b.rawAlleleLength - a.rawAlleleLength;
      return a.alleleType.localeCompare(b.alleleType);
    });

    return {
      scatterPoints: points,
      lpmScatterPoints: lpmPoints,
      waterfallBars: wfBars,
      discoveredMotif: motif
    };
  }, [row, selectedSamples, availableSamples, metadataMap, selectedCategory]);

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
      if (selectedCategory === "AlleleType") {
        map[gVal] = gVal === "Allele 1" ? "#2478d1" : "#eb1c3f";
      } else {
        map[gVal] = getGroupColor(selectedCategory, gVal, i);
      }
    });
    return map;
  }, [activeGroupValues, selectedCategory]);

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
        metadataCount={Object.keys(metadataMap).length}
        fileName={fileName}
        onRemoveMetadata={handleRemoveMetadata}
        fileInputRef={fileInputRef}
        handleFileUpload={handleFileUpload}
        selectedCategory={selectedCategory}
        setSelectedCategory={setSelectedCategory}
        availableCategories={availableCategories}
        subTitleFontSizeEm={subTitleFontSizeEm}
        metaFontSizeEm={metaFontSizeEm}
        legendFontSizeEm={legendFontSizeEm}
      />

      {/* 2. DYNAMIC LEGEND */}
      <OverviewLegend
        selectedCategory={selectedCategory}
        activeGroupValues={activeGroupValues}
        groupColorMap={groupColorMap}
        legendFontSizeEm={legendFontSizeEm}
      />

      {/* 3. FULL-WIDTH ALLELE LENGTH WATERFALL PLOT */}
      <OverviewWaterfallPlot
        bars={waterfallBars}
        maxAxisLen={maxAxisLen}
        selectedCategory={selectedCategory}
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
          subtitle={`Motif: ${discoveredMotif}`}
          points={lpmScatterPoints}
          maxAxisLen={maxAxisLen}
          maxYValue={maxLpmAxisVal}
          yValueKey="lpmCount"
          yAxisFormatter={(v) => Math.round(v)}
          yAxisLabel={`LPM Copy-Number (${discoveredMotif})`}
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
        selectedCategory={selectedCategory}
        floatingRef={refs.setFloating}
        floatingStyles={floatingStyles}
        getFloatingProps={getFloatingProps}
      />
    </div>
  );
}