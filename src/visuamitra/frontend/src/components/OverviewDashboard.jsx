// OverviewDashboard.jsx
import React, { useState, useMemo, useRef } from "react";
import { useFloating, useHover, useFocus, useDismiss, useRole, useInteractions, offset, flip, shift, FloatingPortal } from "@floating-ui/react";

// Helper to add controlled visual jitter to overlapping coordinates
const applyJitter = (val, spread = 0.5) => (val !== null && val !== undefined ? val + (Math.random() - 0.5) * spread : val);

const parseMethylationValues = (val) => {
  if (val === undefined || val === null || val === "" || val === "NA" || val === "." || val === ".,.") {
    return [0, 0];
  }
  let parsed = val;
  if (typeof val === "string" && val.includes("[")) {
    try { 
      parsed = JSON.parse(val.replace(/'/g, '"')); 
    } catch { 
      parsed = val; 
    }
  }
  if (Array.isArray(parsed)) {
    let m1 = Number(parsed[0] || 0);
    let m2 = Number(parsed[1] || m1 || 0);
    return [m1, m2];
  }
  if (typeof parsed === "string" && parsed.includes("|")) {
    const parts = parsed.split("|");
    return [Number(parts[0]?.trim() || 0), Number(parts[1]?.trim() || 0)];
  }
  const num = Number(parsed || 0);
  return [num, num];
};

const extractMotifName = (str) => {
  if (!str || typeof str !== "string") return null;
  const cleaned = str.replace(/[^a-zA-Z0-9-:_]/g, "");
  if (cleaned.includes("-")) return cleaned.split("-")[0].trim();
  if (cleaned.includes(":")) return cleaned.split(":")[0].trim();
  const match = cleaned.match(/[A-Za-z]+/);
  return match ? match[0] : null;
};

const extractPositiveNumber = (val) => {
  if (val === null || val === undefined) return null;
  if (typeof val === "number") return isNaN(val) || val <= 0 ? null : val;
  
  const str = String(val).trim();
  if (str === "" || str === "NA" || str === "." || str === ".," || str === ".,." || str === "None") return null;

  const matches = str.match(/\d+(?:\.\d+)?/g);
  if (!matches) return null;
  
  const num = parseFloat(matches[matches.length - 1]);
  return isNaN(num) || num <= 0 ? null : num;
};

const parseLpmValue = (val) => {
  if (val === null || val === undefined || val === "" || val === "NA" || val === "." || val === ".,.") {
    return [null, null];
  }

  let parsed = val;
  if (typeof val === "string" && (val.includes("[") || val.includes("{"))) {
    try {
      parsed = JSON.parse(val.replace(/'/g, '"'));
    } catch {
      parsed = val;
    }
  }

  if (Array.isArray(parsed)) {
    let a1 = extractPositiveNumber(parsed[0]);
    let a2 = extractPositiveNumber(parsed[1]);

    if (a1 === null && a2 !== null) a1 = a2;
    if (a2 === null && a1 !== null) a2 = a1;

    return [a1, a2];
  }

  if (typeof parsed === "string") {
    const alleleSegments = parsed.split(/[,|/]+/);
    
    let a1 = extractPositiveNumber(alleleSegments[0]);
    let a2 = alleleSegments[1] ? extractPositiveNumber(alleleSegments[1]) : null;

    if (a1 === null && a2 !== null) a1 = a2;
    if (a2 === null && a1 !== null) a2 = a1;

    return [a1, a2];
  }

  const single = extractPositiveNumber(parsed);
  return [single, single];
};

const extractLpmFromDecompTrack = (track) => {
  if (!track) return null;
  const candidateValues = [];
  
  const check = (v) => {
    const num = extractPositiveNumber(v);
    if (num !== null) candidateValues.push(num);
  };

  check(track.lpm);
  check(track.copies);
  check(track.count);
  check(track.length);
  check(track.repeats);

  if (Array.isArray(track.copies)) track.copies.forEach(check);
  if (Array.isArray(track.motifs)) {
    track.motifs.forEach(m => {
      if (typeof m === "object" && m !== null) {
        check(m.copies ?? m.count ?? m.lpm ?? m.length);
      } else {
        check(m);
      }
    });
  }

  return candidateValues.length > 0 ? Math.max(...candidateValues) : null;
};

// CATEGORICAL PALETTES & COLOR GENERATOR
const KNOWN_PALETTES = {
  Gender: { Male: "#1f77b4", Female: "#e377c2", Unknown: "#9467bd", M: "#1f77b4", F: "#e377c2" },
  Sex: { Male: "#1f77b4", Female: "#e377c2", 1: "#1f77b4", 2: "#e377c2", M: "#1f77b4", F: "#e377c2" },
  Population: { EUR: "#2ca02c", AFR: "#ff7f0e", EAS: "#d62728", SAS: "#9467bd", AMR: "#8c564b" }
};

const FALLBACK_SWATCHES = [
  "#2478d1", "#eb1c3f", "#2ca02c", "#ff7f0e", "#9467bd", 
  "#8c564b", "#e377c2", "#17becf", "#bcbd22", "#7f7f7f"
];

const getGroupColor = (category, value, index = 0) => {
  if (!value) return "#94a3b8";
  const strVal = String(value).trim();
  
  for (const catKey of Object.keys(KNOWN_PALETTES)) {
    if (category.toLowerCase().includes(catKey.toLowerCase())) {
      const matched = KNOWN_PALETTES[catKey][strVal] || KNOWN_PALETTES[catKey][strVal.toUpperCase()];
      if (matched) return matched;
    }
  }

  return FALLBACK_SWATCHES[index % FALLBACK_SWATCHES.length];
};

export default function OverviewDashboard({ data, selectedSamples = [], availableSamples = [], baseFontSize = 13 }) {
  const row = data; 

  // Metadata State
  const [metadataMap, setMetadataMap] = useState({});
  const [availableCategories, setAvailableCategories] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState("AlleleType");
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

  // FIXED: Variable names clientX and clientY mapped cleanly to virtual reference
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

  // FIXED: Font calculation math formatted correctly without stray hyphen-newlines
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
          map[sId.split('-')[0]] = attrs;
        }

        setMetadataMap(map);
        setAvailableCategories(categories);
        if (categories.length > 0) {
          setSelectedCategory(categories[0]);
        }
      } catch (err) {
        alert(`Failed to parse metadata file: ${err.message}`);
      }
    };
    reader.readAsText(file);
  };

  if (!row || !row.samples || selectedSamples.length === 0) {
    return (
      <div style={{ padding: "2.5em", textAlign: "center", color: "#666", background: "#fff", borderRadius: "0.625em", fontSize: rootFontSizeRem }}>
        No sample data compiled to generate summary plots.
      </div>
    );
  }

  const scatterPoints = [];
  const lpmScatterPoints = [];
  let discoveredMotif = row.Motif || "NA";

  const defaultAllele1Color = "#2478d1"; 
  const defaultAllele2Color = "#eb1c3f"; 

  selectedSamples.forEach((sampleIdent, idx) => {
    const fullSampleName = typeof sampleIdent === "number" ? availableSamples[sampleIdent] : sampleIdent;
    const samplePrefix = fullSampleName ? fullSampleName.split('-')[0].trim() : "";
    const displayName = samplePrefix || `Sample ${idx}`;
    
    const sample = 
      row.samples[fullSampleName] ||                 
      row.samples[samplePrefix] ||
      row.samples[sampleIdent] ||                        
      row.samples[String(sampleIdent)] ||                
      Object.values(row.samples).find(s => 
        s && (
          String(s.SampleID) === String(fullSampleName) || 
          String(s.SampleID || "").split('-')[0].trim() === samplePrefix ||
          (fullSampleName && s.SampleID && fullSampleName.startsWith(s.SampleID.split('-')[0]))
        )
      );

    if (!sample) return;

    const sampleMeta = metadataMap[fullSampleName] || metadataMap[samplePrefix] || metadataMap[sample?.SampleID] || {};

    const track1Len = sample.parsedDecomp?.[0]?.lengths?.reduce((a, b) => a + (Number(b) || 0), 0) || 0;
    const track2Len = sample.parsedDecomp?.[1]?.lengths?.reduce((a, b) => a + (Number(b) || 0), 0) || 0;
    
    const len1 = Number(sample.alleleLen1 || track1Len || 0);
    const len2 = Number(sample.alleleLen2 || track2Len || (sample.parsedDecomp?.length > 1 ? len1 : 0));

    const hasValidLen1 = !isNaN(len1) && len1 > 0;
    const hasValidLen2 = !isNaN(len2) && len2 > 0;

    if (!hasValidLen1 && !hasValidLen2) return;

    const rawMeth = sample.Mean_meth || sample.meanMeth;
    const hasMethData = rawMeth && rawMeth !== "NA" && rawMeth !== "." && rawMeth !== ".,." && rawMeth !== "";

    if (hasMethData) {
      const [rawM1, rawM2] = parseMethylationValues(rawMeth);
      const m1 = rawM1 > 1.0 ? rawM1 / 100 : rawM1;
      const m2 = rawM2 > 1.0 ? rawM2 / 100 : rawM2;

      if (hasValidLen1 && !isNaN(m1)) {
        const groupVal = selectedCategory === "AlleleType" ? "Allele 1" : (sampleMeta[selectedCategory] || "Unassigned");
        scatterPoints.push({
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
        scatterPoints.push({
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

        if (discoveredMotif === "NA" || !discoveredMotif) {
          discoveredMotif = extractMotifName(String(rawLpm)) || row.Motif || "NA";
        }
      }
    }

    if ((a1LpmCount === null && a2LpmCount === null) && sample.parsedDecomp && Array.isArray(sample.parsedDecomp)) {
      a1LpmCount = extractLpmFromDecompTrack(sample.parsedDecomp[0]);
      a2LpmCount = extractLpmFromDecompTrack(sample.parsedDecomp[1]) ?? a1LpmCount;
    }

    if (hasValidLen1 && a1LpmCount !== null) {
      const groupVal = selectedCategory === "AlleleType" ? "Allele 1" : (sampleMeta[selectedCategory] || "Unassigned");
      lpmScatterPoints.push({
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
      lpmScatterPoints.push({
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

  const activeGroupValues = Array.from(
    new Set([...scatterPoints, ...lpmScatterPoints].map((p) => p.groupVal))
  ).sort();

  const groupColorMap = {};
  activeGroupValues.forEach((gVal, i) => {
    if (selectedCategory === "AlleleType") {
      groupColorMap[gVal] = gVal === "Allele 1" ? defaultAllele1Color : defaultAllele2Color;
    } else {
      groupColorMap[gVal] = getGroupColor(selectedCategory, gVal, i);
    }
  });

  if (scatterPoints.length === 0 && lpmScatterPoints.length === 0) {
    return (
      <div style={{ padding: "2.5em", textAlign: "center", color: "#666", background: "#fff", borderRadius: "0.625em", fontSize: rootFontSizeRem }}>
        No valid data found for the selected cohort.
      </div>
    );
  }

  const allLengths = [...scatterPoints, ...lpmScatterPoints].map(p => p.rawAlleleLength);
  const maxAxisLen = allLengths.length > 0 ? Math.max(...allLengths, 50) * 1.12 : 500;
  
  const allLpmCounts = lpmScatterPoints.map(p => p.rawLpmCount);
  const maxLpmAxisVal = allLpmCounts.length > 0 ? Math.max(...allLpmCounts, 5) * 1.15 : 25;

  const chartWidth = 540;
  const chartHeight = 420;
  const padding = { top: 30, right: 35, bottom: 55, left: 65 };
  const plotWidth = chartWidth - padding.left - padding.right;
  const plotHeight = chartHeight - padding.top - padding.bottom;

  const getX = (len) => padding.left + (len / maxAxisLen) * plotWidth;
  const getYMeth = (meth) => padding.top + plotHeight - (meth * plotHeight);
  const getYLpm = (count) => padding.top + plotHeight - ((count / maxLpmAxisVal) * plotHeight);

  const pointRadius = lpmScatterPoints.length > 100 ? 3.5 : 4.5;
  const pointOpacity = 1.0;

  return (
    <div style={{ width: "100%", background: "#fff", padding: "1.25em", borderRadius: "0.625em", border: "0.0625em solid #eee", boxSizing: "border-box", fontSize: rootFontSizeRem, display: "flex", flexDirection: "column", gap: "1.25em" }}>
      
      {/* HEADER BAR WITH METADATA FILE UPLOAD & CLASSIFICATION DROPDOWN */}
      <div style={{ borderBottom: "0.0625em solid #f0f0f0", paddingBottom: "1em", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "1em" }}>
        <div>
          <div style={{ fontSize: subTitleFontSizeEm, color: "#1e293b", fontWeight: "700" }}>
            Cross-sample-wide statistics
          </div>
          <div style={{ fontSize: metaFontSizeEm, color: "#64748b", marginTop: "0.2em" }}>
            {Object.keys(metadataMap).length > 0 
              ? `✓ Custom metadata attached (${Object.keys(metadataMap).length} samples)` 
              : "Upload CSV/TSV metadata to classify cohort data"}
          </div>
        </div>

        {/* CONTROLS */}
        <div style={{ display: "flex", alignItems: "center", gap: "1em" }}>
          <button
            onClick={() => fileInputRef.current?.click()}
            style={{
              padding: "0.45em 0.85em",
              background: "#1e293b",
              color: "#ffffff",
              border: "none",
              borderRadius: "0.375em",
              cursor: "pointer",
              fontWeight: "600",
              fontSize: legendFontSizeEm,
              display: "flex",
              alignItems: "center",
              gap: "0.4em",
              boxShadow: "0 1px 2px rgba(0,0,0,0.08)"
            }}
          >
            📁 Upload Metadata (CSV/TSV)
          </button>
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileUpload}
            accept=".csv,.tsv,.txt,.ped"
            style={{ display: "none" }}
          />

          <div style={{ display: "flex", alignItems: "center", gap: "0.5em" }}>
            <label style={{ fontWeight: "700", color: "#334155", fontSize: legendFontSizeEm }}>
              Classify By:
            </label>
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              style={{
                padding: "0.4em 0.75em",
                borderRadius: "0.375em",
                border: "0.0625em solid #cbd5e1",
                fontSize: legendFontSizeEm,
                fontWeight: "600",
                color: "#0f172a",
                background: "#ffffff",
                outline: "none"
              }}
            >
              <option value="AlleleType">Allele Index (Default)</option>
              {availableCategories.map((cat) => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* DYNAMIC LEGEND BADGES */}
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

      {/* GRID CONTAINER */}
      <div style={{ display: "flex", flexDirection: "row", gap: "1.25em", width: "100%", boxSizing: "border-box" }}>
        
        {/* LEFT CHART AREA: METHYLATION */}
        <div style={{ flex: 1, minWidth: "0", border: "0.0625em solid #f0f0f0", padding: "0.75em", borderRadius: "0.375em" }}>
          <div style={{ marginBottom: "0.875em" }}>
            <h4 style={{ margin: 0, fontSize: "1em", fontWeight: "bold", color: "#333" }}>
              Allele Length vs. Mean Methylation
            </h4>
            <div style={{ fontSize: metaFontSizeEm, color: "#666", marginTop: "0.125em" }}>
              Plotting <strong>{scatterPoints.length}</strong> alleles in total
            </div>
          </div>
          <svg width="100%" height={chartHeight} viewBox={`0 0 ${chartWidth} ${chartHeight}`} style={{ display: "block", overflow: "visible" }}>
            {[0.0, 0.25, 0.50, 0.75, 1.0].map((pct, i) => {
              const yPos = getYMeth(pct);
              return (
                <g key={`y-grid-m-${i}`}>
                  <line x1={padding.left} y1={yPos} x2={chartWidth - padding.right} y2={yPos} stroke="#f5f5f5" strokeWidth={pct === 0 ? 1.5 : 1} />
                  <text x={padding.left - 10} y={yPos + 4} textAnchor="end" style={{ fontSize: tickFontSizeEm, fill: "#666" }}>
                    {(pct * 100).toFixed(0)}%
                  </text>
                </g>
              );
            })}

            {[0, 0.25, 0.5, 0.75, 1.0].map((ratio, i) => {
              const val = Math.round(ratio * maxAxisLen);
              const xPos = getX(val);
              return (
                <g key={`x-grid-m-${i}`}>
                  <line x1={xPos} y1={padding.top} x2={xPos} y2={padding.top + plotHeight} stroke="#f5f5f5" strokeWidth={i === 0 ? 1.5 : 1} />
                  <text x={xPos} y={padding.top + plotHeight + 16} textAnchor="middle" style={{ fontSize: tickFontSizeEm, fill: "#666" }}>
                    {val}
                  </text>
                </g>
              );
            })}

            <line x1={padding.left} y1={padding.top + plotHeight} x2={chartWidth - padding.right} y2={padding.top + plotHeight} stroke="#666" strokeWidth="1.2" />
            <line x1={padding.left} y1={padding.top} x2={padding.left} y2={padding.top + plotHeight} stroke="#666" strokeWidth="1.2" />

            <text x={padding.left + plotWidth / 2} y={chartHeight - 15} textAnchor="middle" style={{ fontSize: metaFontSizeEm, fill: "#333", fontWeight: "600" }}>
              Allele Length (bp)
            </text>
            <text x={15} y={padding.top + plotHeight / 2} transform={`rotate(-90, 15, ${padding.top + plotHeight / 2})`} textAnchor="middle" style={{ fontSize: metaFontSizeEm, fill: "#333", fontWeight: "600" }}>
              Methylation Percentage
            </text>

            {scatterPoints.map((pt, i) => {
              const cx = getX(pt.alleleLength);
              const cy = getYMeth(pt.methylation);
              const r = pointRadius;
              const color = groupColorMap[pt.groupVal] || pt.defaultColor;

              return (
                <g key={`m-dots-${i}`}>
                  {pt.shape === "circle" ? (
                    <circle
                      cx={cx}
                      cy={cy}
                      r={r}
                      fill={color}
                      fillOpacity={pointOpacity}
                      stroke="#fff"
                      strokeWidth={0.5}
                      onMouseEnter={(e) => handlePointHover(e, pt)}
                      onMouseLeave={handlePointLeave}
                      style={{ cursor: "pointer" }}
                    />
                  ) : (
                    <polygon
                      points={`${cx},${cy - r - 1.3} ${cx + r + 1.3},${cy} ${cx},${cy + r + 1.3} ${cx - r - 1.3},${cy}`}
                      fill={color}
                      fillOpacity={pointOpacity}
                      stroke="#fff"
                      strokeWidth={0.5}
                      onMouseEnter={(e) => handlePointHover(e, pt)}
                      onMouseLeave={handlePointLeave}
                      style={{ cursor: "pointer" }}
                    />
                  )}
                </g>
              );
            })}
          </svg>
        </div>

        {/* RIGHT CHART AREA: LPM COPY NUMBER */}
        <div style={{ flex: 1, minWidth: "0", border: "0.0625em solid #f0f0f0", padding: "0.75em", borderRadius: "0.375em" }}>
          <div style={{ marginBottom: "0.875em" }}>
            <h4 style={{ margin: 0, fontSize: "1em", fontWeight: "bold", color: "#333" }}>
              Allele Length vs. LPM's (Longest Pure Motif) Copy Number
            </h4>
            <div style={{ fontSize: metaFontSizeEm, color: "#666", marginTop: "0.125em" }}>
              Motif: <strong>{discoveredMotif}</strong> | Plotting <strong>{lpmScatterPoints.length}</strong> alleles in total
            </div>
          </div>
          <svg width="100%" height={chartHeight} viewBox={`0 0 ${chartWidth} ${chartHeight}`} style={{ display: "block", overflow: "visible" }}>
            {[0, 0.25, 0.5, 0.75, 1.0].map((ratio, i) => {
              const countVal = Math.round(ratio * maxLpmAxisVal);
              const yPos = getYLpm(countVal);
              return (
                <g key={`y-grid-l-${i}`}>
                  <line x1={padding.left} y1={yPos} x2={chartWidth - padding.right} y2={yPos} stroke="#f5f5f5" strokeWidth={i === 0 ? 1.5 : 1} />
                  <text x={padding.left - 10} y={yPos + 4} textAnchor="end" style={{ fontSize: tickFontSizeEm, fill: "#666" }}>
                    {countVal}
                  </text>
                </g>
              );
            })}

            {[0, 0.25, 0.5, 0.75, 1.0].map((ratio, i) => {
              const val = Math.round(ratio * maxAxisLen);
              const xPos = getX(val);
              return (
                <g key={`x-grid-l-${i}`}>
                  <line x1={xPos} y1={padding.top} x2={xPos} y2={padding.top + plotHeight} stroke="#f5f5f5" strokeWidth={i === 0 ? 1.5 : 1} />
                  <text x={xPos} y={padding.top + plotHeight + 16} textAnchor="middle" style={{ fontSize: tickFontSizeEm, fill: "#666" }}>
                    {val}
                  </text>
                </g>
              );
            })}

            <line x1={padding.left} y1={padding.top + plotHeight} x2={chartWidth - padding.right} y2={padding.top + plotHeight} stroke="#666" strokeWidth="1.2" />
            <line x1={padding.left} y1={padding.top} x2={padding.left} y2={padding.top + plotHeight} stroke="#666" strokeWidth="1.2" />

            <text x={padding.left + plotWidth / 2} y={chartHeight - 15} textAnchor="middle" style={{ fontSize: metaFontSizeEm, fill: "#333", fontWeight: "600" }}>
              Allele Length (bp)
            </text>
            <text x={15} y={padding.top + plotHeight / 2} transform={`rotate(-90, 15, ${padding.top + plotHeight / 2})`} textAnchor="middle" style={{ fontSize: metaFontSizeEm, fill: "#333", fontWeight: "600" }}>
              LPM Copy-Number ({discoveredMotif})
            </text>

            {lpmScatterPoints.map((pt, i) => {
              const cx = getX(pt.alleleLength);
              const cy = getYLpm(pt.lpmCount);
              const r = pointRadius;
              const color = groupColorMap[pt.groupVal] || pt.defaultColor;

              return (
                <g key={`lpm-dots-${i}`}>
                  {pt.shape === "circle" ? (
                    <circle
                      cx={cx}
                      cy={cy}
                      r={r}
                      fill={color}
                      fillOpacity={pointOpacity}
                      stroke="#fff"
                      strokeWidth={0.5}
                      onMouseEnter={(e) => handlePointHover(e, pt)}
                      onMouseLeave={handlePointLeave}
                      style={{ cursor: "pointer" }}
                    />
                  ) : (
                    <polygon
                      points={`${cx},${cy - r - 1.3} ${cx + r + 1.3},${cy} ${cx},${cy + r + 1.3} ${cx - r - 1.3},${cy}`}
                      fill={color}
                      fillOpacity={pointOpacity}
                      stroke="#fff"
                      strokeWidth={0.5}
                      onMouseEnter={(e) => handlePointHover(e, pt)}
                      onMouseLeave={handlePointLeave}
                      style={{ cursor: "pointer" }}
                    />
                  )}
                </g>
              );
            })}
          </svg>
        </div>

      </div>

      {/* FLOATING UI ZERO-DELAY HOVERCARD OVERLAY */}
      {isOpen && activePt && (
        <FloatingPortal>
          <div
            ref={refs.setFloating}
            style={{
              ...floatingStyles,
              zIndex: 99999,
              background: "rgba(15, 23, 42, 0.94)",
              backdropFilter: "blur(6px)",
              color: "#f8fafc",
              padding: "0.65em 0.85em",
              borderRadius: "0.5em",
              boxShadow: "0 10px 25px -5px rgba(0, 0, 0, 0.3), 0 8px 10px -6px rgba(0, 0, 0, 0.3)",
              border: "1px solid rgba(255, 255, 255, 0.15)",
              fontSize: "0.82em",
              pointerEvents: "none",
              display: "flex",
              flexDirection: "column",
              gap: "0.3em",
              minWidth: "180px"
            }}
            {...getFloatingProps()}
          >
            <div style={{ fontWeight: "700", color: "#38bdf8", borderBottom: "1px solid rgba(255, 255, 255, 0.15)", paddingBottom: "0.3em" }}>
              {activePt.fullName}
            </div>
            
            <div style={{ display: "grid", gridTemplateColumns: "auto auto", gap: "0.2em 0.8em" }}>
              <span style={{ color: "#94a3b8" }}>Allele Type:</span>
              <span style={{ fontWeight: "600" }}>{activePt.alleleType}</span>

              <span style={{ color: "#94a3b8" }}>Allele Length:</span>
              <span style={{ fontWeight: "600" }}>{activePt.rawAlleleLength} bp</span>

              {activePt.rawMethylation !== undefined && (
                <>
                  <span style={{ color: "#94a3b8" }}>Methylation:</span>
                  <span style={{ fontWeight: "600" }}>{(activePt.rawMethylation * 100).toFixed(1)}%</span>
                </>
              )}

              {activePt.rawLpmCount !== undefined && (
                <>
                  <span style={{ color: "#94a3b8" }}>LPM Copies:</span>
                  <span style={{ fontWeight: "600" }}>{activePt.rawLpmCount}</span>
                </>
              )}

              {selectedCategory !== "AlleleType" && (
                <>
                  <span style={{ color: "#94a3b8" }}>{selectedCategory}:</span>
                  <span style={{ fontWeight: "600", color: "#f43f5e" }}>{activePt.groupVal}</span>
                </>
              )}
            </div>

            {Object.keys(activePt.metadata || {}).length > 0 && selectedCategory === "AlleleType" && (
              <div style={{ borderTop: "1px dashed rgba(255,255,255,0.15)", paddingTop: "0.3em", marginTop: "0.2em", display: "flex", flexDirection: "column", gap: "0.15em" }}>
                {Object.entries(activePt.metadata).map(([k, v]) => (
                  <div key={k} style={{ display: "flex", justifyContent: "space-between", fontSize: "0.95em" }}>
                    <span style={{ color: "#94a3b8" }}>{k}:</span>
                    <span>{v}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </FloatingPortal>
      )}

    </div>
  );
}