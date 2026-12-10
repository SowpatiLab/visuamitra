import React, { useState, useEffect } from "react";

export default function CutoffModal({ 
  isOpen, 
  onClose, 
  cutoffs = {}, 
  defaultCutoffs = {}, 
  geneName = "",
  motif = "",
  pathogenicMotifsList = [], // e.g. ["CAG", "CCG"]
  allAvailableMotifs = [],   // Motifs from Legend e.g. ["CAG", "CCG", "AGG", "GCC"]
  customMotifCutoffs = {},   // Pre-existing custom motif overrides { "AGG": { benignMax: 10, ... } }
  onApply, 
  onRestore, 
  baseFontSize = 18 
}) {
  // Active selected motif from known pathogenic list
  const [selectedPathMotif, setSelectedPathMotif] = useState(motif);

  // Main Cutoff State (for selectedPathMotif)
  const [benignMax, setBenignMax] = useState("");
  const [interMin, setInterMin] = useState("");
  const [interMax, setInterMax] = useState("");
  const [pathMin, setPathMin] = useState("");

  // "Add Custom Motif" Form State
  const [newMotif, setNewMotif] = useState("");
  const [newBenignMax, setNewBenignMax] = useState("");
  const [newInterMin, setNewInterMin] = useState("");
  const [newInterMax, setNewInterMax] = useState("");
  const [newPathMin, setNewPathMin] = useState("");

  // List of added custom motif overrides
  const [addedCutoffs, setAddedCutoffs] = useState({});

  const isValidVal = (val) =>
    val !== undefined &&
    val !== null &&
    val !== "" &&
    val !== "NA" &&
    !isNaN(val) &&
    Number(val) >= 0;

  useEffect(() => {
    if (isOpen) {
      setSelectedPathMotif(motif || (pathogenicMotifsList[0] ?? ""));
      const initBenign = cutoffs?.benignMax ?? cutoffs?.benign_max;
      const initInterMin = cutoffs?.interMin ?? cutoffs?.intermediate_min;
      const initInterMax = cutoffs?.interMax ?? cutoffs?.intermediate_max;
      const initPathMin = cutoffs?.pathMin ?? cutoffs?.pathogenic_min;

      setBenignMax(isValidVal(initBenign) ? initBenign : "");
      setInterMin(isValidVal(initInterMin) ? initInterMin : "");
      setInterMax(isValidVal(initInterMax) ? initInterMax : "");
      setPathMin(isValidVal(initPathMin) ? initPathMin : "");
      setAddedCutoffs(customMotifCutoffs || {});
    }
  }, [isOpen, cutoffs, motif, pathogenicMotifsList, customMotifCutoffs]);

  if (!isOpen) return null;

  const labelFontSizeEm = "0.9em";
  const smallTextFontSizeEm = "0.8em";
  const headerFontSizeEm = "1.25em";

  const activeMotifLen = selectedPathMotif ? selectedPathMotif.length : 0;

  const formatBpHelper = (repeats, len = activeMotifLen) => {
    if (!isValidVal(repeats)) return "";
    const num = Number(repeats);
    if (len > 0) {
      return `${num} units (~${num * len} bp)`;
    }
    return `${num} units`;
  };

  // Resolve defaults (supports both camelCase and snake_case keys)
  const defBenignMax = defaultCutoffs?.benignMax ?? defaultCutoffs?.benign_max;
  const defInterMin  = defaultCutoffs?.interMin  ?? defaultCutoffs?.intermediate_min;
  const defInterMax  = defaultCutoffs?.interMax  ?? defaultCutoffs?.intermediate_max;
  const defPathMin   = defaultCutoffs?.pathMin   ?? defaultCutoffs?.pathogenic_min;

  // Detect contraction mode (e.g., HMNR7_VWA1 where benign threshold > pathogenic threshold)
  const effBenignMax = isValidVal(benignMax) ? Number(benignMax) : isValidVal(defBenignMax) ? Number(defBenignMax) : null;
  const effPathMin   = isValidVal(pathMin)   ? Number(pathMin)   : isValidVal(defPathMin)   ? Number(defPathMin)   : null;
  const isContractionMode = effBenignMax !== null && effPathMin !== null && effBenignMax > effPathMin;
  const resolvedGene =
    geneName ||
    defaultCutoffs?.Gene ||
    defaultCutoffs?.LocusID ||
    defaultCutoffs?.gene ||
    "";
  const resolvedMotif = selectedPathMotif || motif || "";
  const mechanismLabel = isContractionMode ? "Contraction" : "Expansion";

  const handleAddCustomMotifRule = () => {
    if (!newMotif) return;

    const newRule = {
      benignMax: newBenignMax === "" ? null : Number(newBenignMax),
      interMin: newInterMin === "" ? null : Number(newInterMin),
      interMax: newInterMax === "" ? null : Number(newInterMax),
      pathMin: newPathMin === "" ? null : Number(newPathMin),
    };

    setAddedCutoffs((prev) => ({
      ...prev,
      [newMotif]: newRule
    }));

    // Reset Form
    setNewMotif("");
    setNewBenignMax("");
    setNewInterMin("");
    setNewInterMax("");
    setNewPathMin("");
  };

  const handleRemoveCustomMotifRule = (targetMotif) => {
    setAddedCutoffs((prev) => {
      const copy = { ...prev };
      delete copy[targetMotif];
      return copy;
    });
  };

  const handleApply = () => {
    onApply({
      selectedMotif: selectedPathMotif,
      mainCutoffs: {
        benignMax: benignMax === "" ? null : Number(benignMax),
        interMin: interMin === "" ? null : Number(interMin),
        interMax: interMax === "" ? null : Number(interMax),
        pathMin: pathMin === "" ? null : Number(pathMin),
      },
      customMotifCutoffs: addedCutoffs
    });
    onClose();
  };

  const handleRestoreDefaults = () => {
    setBenignMax("");
    setInterMin("");
    setInterMax("");
    setPathMin("");
    setAddedCutoffs({});
    if (onRestore) onRestore();
  };

  return (
    <div
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: "rgba(0, 0, 0, 0.45)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 1000,
        backdropFilter: "blur(3px)"
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: "#ffffff",
          borderRadius: "0.65em",
          padding: "1.75em",
          width: "42vw",
          minWidth: "480px",
          maxWidth: "720px",
          maxHeight: "85vh",
          overflowY: "auto",
          boxShadow: "0 0.75em 1.5em rgba(0,0,0,0.18)",
          border: "0.0625em solid #cbd5e1",
          display: "flex",
          flexDirection: "column",
          gap: "1.25em",
          fontSize: `${baseFontSize / 16}rem`
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
          <div>
            <h3 style={{ margin: 0, fontSize: headerFontSizeEm, color: "#0f172a", fontWeight: "700", lineHeight: 1.25 }}>
              Edit Pathogenicity Cutoffs
            </h3>
            <span style={{ fontSize: labelFontSizeEm, color: "#64748b", marginTop: "0.25em", display: "inline-block" }}>
              Configure threshold rules for target repeat motifs
            </span>
          </div>
          <button
            onClick={onClose}
            style={{
              background: "none", border: "none", fontSize: "1.5em", cursor: "pointer", color: "#94a3b8", fontWeight: "bold"
            }}
          >
            ×
          </button>
        </div>

        {/* Locus / Motif / Mechanism Tag */}
        <div style={{ display: "flex", alignItems: "center" }}>
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "0.45em",
              padding: "0.35em 0.8em",
              borderRadius: "9999px",
              fontSize: smallTextFontSizeEm,
              fontWeight: "700",
              backgroundColor: isContractionMode ? "#fef2f2" : "#eaf3ec",
              color: isContractionMode ? "#b91c1c" : "#256335",
              border: `1px solid ${isContractionMode ? "#fecaca" : "#bbf7d0"}`
            }}
          >
            {[resolvedGene, resolvedMotif, mechanismLabel].filter(Boolean).join(" - ")}
          </span>
        </div>

        {/* SECTION 2: Standard Threshold Inputs Grid */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1em" }}>
          {/* Benign Max / Min */}
          <div style={{ display: "flex", flexDirection: "column", gap: "0.35em" }}>
            <label style={{ fontSize: labelFontSizeEm, fontWeight: "600", color: "#334155" }}>
              {isContractionMode ? "Benign Min (Units)" : "Benign Max (Units)"}
            </label>
            <input
              type="number"
              placeholder={isValidVal(defBenignMax) ? `Default: ${defBenignMax}` : "N/A"}
              value={benignMax}
              onChange={(e) => setBenignMax(e.target.value)}
              style={inputStyle(labelFontSizeEm)}
            />
            <span style={{ fontSize: smallTextFontSizeEm, color: "#64748b" }}>
              {benignMax !== ""
                ? `${formatBpHelper(benignMax)} (${isContractionMode ? "≥" : "≤"} is Benign)`
                : isValidVal(defBenignMax)
                ? `Default: ${formatBpHelper(defBenignMax)} (${isContractionMode ? "≥" : "≤"} is Benign)`
                : isContractionMode
                ? "≥ threshold is Benign"
                : "≤ threshold is Benign"}
            </span>
          </div>

          {/* Inter Min */}
          <div style={{ display: "flex", flexDirection: "column", gap: "0.35em" }}>
            <label style={{ fontSize: labelFontSizeEm, fontWeight: "600", color: "#334155" }}>
              Inter. Min (Units)
            </label>
            <input
              type="number"
              placeholder={isValidVal(defInterMin) ? `Default: ${defInterMin}` : "N/A"}
              value={interMin}
              onChange={(e) => setInterMin(e.target.value)}
              style={inputStyle(labelFontSizeEm)}
            />
            <span style={{ fontSize: smallTextFontSizeEm, color: "#64748b" }}>
              {interMin !== ""
                ? formatBpHelper(interMin)
                : isValidVal(defInterMin)
                ? `Default: ${formatBpHelper(defInterMin)}`
                : "Start of intermediate zone"}
            </span>
          </div>

          {/* Inter Max */}
          <div style={{ display: "flex", flexDirection: "column", gap: "0.35em" }}>
            <label style={{ fontSize: labelFontSizeEm, fontWeight: "600", color: "#334155" }}>
              Inter. Max (Units)
            </label>
            <input
              type="number"
              placeholder={isValidVal(defInterMax) ? `Default: ${defInterMax}` : "N/A"}
              value={interMax}
              onChange={(e) => setInterMax(e.target.value)}
              style={inputStyle(labelFontSizeEm)}
            />
            <span style={{ fontSize: smallTextFontSizeEm, color: "#64748b" }}>
              {interMax !== ""
                ? formatBpHelper(interMax)
                : isValidVal(defInterMax)
                ? `Default: ${formatBpHelper(defInterMax)}`
                : "End of intermediate zone"}
            </span>
          </div>

          {/* Path Min / Max */}
          <div style={{ display: "flex", flexDirection: "column", gap: "0.35em" }}>
            <label style={{ fontSize: labelFontSizeEm, fontWeight: "600", color: "#334155" }}>
              {isContractionMode ? "Pathogenic Max (Units)" : "Pathogenic Min (Units)"}
            </label>
            <input
              type="number"
              placeholder={isValidVal(defPathMin) ? `Default: ${defPathMin}` : "N/A"}
              value={pathMin}
              onChange={(e) => setPathMin(e.target.value)}
              style={inputStyle(labelFontSizeEm)}
            />
            <span style={{ fontSize: smallTextFontSizeEm, color: "#64748b" }}>
              {pathMin !== ""
                ? `${formatBpHelper(pathMin)} (${isContractionMode ? "≤" : "≥"} is Pathogenic)`
                : isValidVal(defPathMin)
                ? `Default: ${formatBpHelper(defPathMin)} (${isContractionMode ? "≤" : "≥"} is Pathogenic)`
                : isContractionMode
                ? "≤ threshold is Pathogenic"
                : "≥ threshold is Pathogenic"}
            </span>
          </div>
        </div>

        <hr style={{ border: "none", borderTop: "1px solid #e2e8f0", margin: "0.5em 0" }} />

        {/* SECTION 3: Add Custom Motif Rule */}
        <div style={{ display: "flex", flexDirection: "column", gap: "0.75em" }}>
          <h4 style={{ margin: 0, fontSize: labelFontSizeEm, color: "#1e293b", fontWeight: "700" }}>
            Add Custom Pathogenic Motif Rule
          </h4>

          <div style={{ display: "grid", gridTemplateColumns: "1.5fr 1fr 1fr 1fr 1fr", gap: "0.5em", alignItems: "center" }}>
            {/* Select motif from Legend */}
            <select
              value={newMotif}
              onChange={(e) => setNewMotif(e.target.value)}
              style={inputStyle(smallTextFontSizeEm)}
            >
              <option value="">Select Motif...</option>
              {allAvailableMotifs.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>

            <input
              type="number"
              placeholder="Benign Max"
              value={newBenignMax}
              onChange={(e) => setNewBenignMax(e.target.value)}
              style={inputStyle(smallTextFontSizeEm)}
            />
            <input
              type="number"
              placeholder="Inter. Min"
              value={newInterMin}
              onChange={(e) => setNewInterMin(e.target.value)}
              style={inputStyle(smallTextFontSizeEm)}
            />
            <input
              type="number"
              placeholder="Inter. Max"
              value={newInterMax}
              onChange={(e) => setNewInterMax(e.target.value)}
              style={inputStyle(smallTextFontSizeEm)}
            />
            <input
              type="number"
              placeholder="Path. Min"
              value={newPathMin}
              onChange={(e) => setNewPathMin(e.target.value)}
              style={inputStyle(smallTextFontSizeEm)}
            />
          </div>

          <button
            onClick={handleAddCustomMotifRule}
            disabled={!newMotif}
            style={{
              alignSelf: "flex-end",
              background: newMotif ? "#2563eb" : "#cbd5e1",
              color: "#ffffff",
              border: "none",
              borderRadius: "0.3em",
              padding: "0.4em 0.8em",
              fontSize: smallTextFontSizeEm,
              fontWeight: "600",
              cursor: newMotif ? "pointer" : "not-allowed"
            }}
          >
            + Add Motif Rule
          </button>
        </div>

        {/* List of Added Custom Rules */}
        {Object.keys(addedCutoffs).length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: "0.5em", background: "#f1f5f9", padding: "0.75em", borderRadius: "0.375em" }}>
            <span style={{ fontSize: smallTextFontSizeEm, fontWeight: "700", color: "#334155" }}>
              Active Custom Motif Rules:
            </span>
            {Object.entries(addedCutoffs).map(([mName, rules]) => (
              <div key={mName} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", background: "#ffffff", padding: "0.35em 0.6em", borderRadius: "0.25em", border: "1px solid #cbd5e1", fontSize: smallTextFontSizeEm }}>
                <span>
                  <strong>{mName}</strong>:{" "}
                  {rules.benignMax !== null && rules.pathMin !== null && rules.benignMax > rules.pathMin
                    ? `Benign Min: ${rules.benignMax}, Inter: ${rules.interMin ?? "N/A"}-${rules.interMax ?? "N/A"}, Path Max: ${rules.pathMin}`
                    : `Benign Max: ${rules.benignMax ?? "N/A"}, Inter: ${rules.interMin ?? "N/A"}-${rules.interMax ?? "N/A"}, Path Min: ${rules.pathMin ?? "N/A"}`}
                </span>
                <button
                  onClick={() => handleRemoveCustomMotifRule(mName)}
                  style={{ background: "none", border: "none", color: "#ef4444", fontWeight: "700", cursor: "pointer" }}
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Action Buttons */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: "0.75em" }}>
          <button
            onClick={handleRestoreDefaults}
            style={{
              background: "#f1f5f9", color: "#334155", border: "0.0625em solid #cbd5e1", borderRadius: "0.3em", padding: "0.5em 0.9em", fontSize: labelFontSizeEm, fontWeight: "600", cursor: "pointer"
            }}
          >
            Restore Defaults
          </button>

          <button
            onClick={handleApply}
            style={{
              background: "#328547", color: "#ffffff", border: "none", borderRadius: "0.3em", padding: "0.5em 1.25em", fontSize: labelFontSizeEm, fontWeight: "600", cursor: "pointer"
            }}
          >
            Apply
          </button>
        </div>
      </div>
    </div>
  );
}

const inputStyle = (fontSize) => ({
  padding: "0.5em 0.75em",
  fontSize: fontSize,
  fontWeight: "600",
  color: "#0f172a",
  border: "0.0625em solid #cbd5e1",
  borderRadius: "0.3em",
  background: "#ffffff",
  outline: "none"
});