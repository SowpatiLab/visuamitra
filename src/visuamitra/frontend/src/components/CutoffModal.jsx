import React, { useState, useEffect } from "react";

export default function CutoffModal({ 
  isOpen, 
  onClose, 
  cutoffs = {}, 
  defaultCutoffs = {}, 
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

  const isValidVal = (val) => val !== undefined && val !== null && val !== "" && val !== "NA" && !isNaN(val);

  useEffect(() => {
    if (isOpen) {
      setSelectedPathMotif(motif || (pathogenicMotifsList[0] ?? ""));
      setBenignMax(isValidVal(cutoffs?.benignMax) ? cutoffs.benignMax : "");
      setInterMin(isValidVal(cutoffs?.interMin) ? cutoffs.interMin : "");
      setInterMax(isValidVal(cutoffs?.interMax) ? cutoffs.interMax : "");
      setPathMin(isValidVal(cutoffs?.pathMin) ? cutoffs.pathMin : "");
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

        

        {/* SECTION 2: Standard Threshold Inputs Grid */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1em" }}>
          {/* Benign Max */}
          <div style={{ display: "flex", flexDirection: "column", gap: "0.35em" }}>
            <label style={{ fontSize: labelFontSizeEm, fontWeight: "600", color: "#334155" }}>
              Benign Max (Units)
            </label>
            <input
              type="number"
              placeholder={isValidVal(defaultCutoffs?.benignMax) ? `Default: ${defaultCutoffs.benignMax}` : "N/A"}
              value={benignMax}
              onChange={(e) => setBenignMax(e.target.value)}
              style={inputStyle(labelFontSizeEm)}
            />
            <span style={{ fontSize: smallTextFontSizeEm, color: "#64748b" }}>
              {benignMax !== "" ? formatBpHelper(benignMax) : isValidVal(defaultCutoffs?.benignMax) ? `Default: ${formatBpHelper(defaultCutoffs.benignMax)}` : "≤ threshold is Benign"}
            </span>
          </div>

          {/* Inter Min */}
          <div style={{ display: "flex", flexDirection: "column", gap: "0.35em" }}>
            <label style={{ fontSize: labelFontSizeEm, fontWeight: "600", color: "#334155" }}>
              Inter. Min (Units)
            </label>
            <input
              type="number"
              placeholder={isValidVal(defaultCutoffs?.interMin) ? `Default: ${defaultCutoffs.interMin}` : "N/A"}
              value={interMin}
              onChange={(e) => setInterMin(e.target.value)}
              style={inputStyle(labelFontSizeEm)}
            />
            <span style={{ fontSize: smallTextFontSizeEm, color: "#64748b" }}>
              {interMin !== "" ? formatBpHelper(interMin) : isValidVal(defaultCutoffs?.interMin) ? `Default: ${formatBpHelper(defaultCutoffs.interMin)}` : "Start of intermediate zone"}
            </span>
          </div>

          {/* Inter Max */}
          <div style={{ display: "flex", flexDirection: "column", gap: "0.35em" }}>
            <label style={{ fontSize: labelFontSizeEm, fontWeight: "600", color: "#334155" }}>
              Inter. Max (Units)
            </label>
            <input
              type="number"
              placeholder={isValidVal(defaultCutoffs?.interMax) ? `Default: ${defaultCutoffs.interMax}` : "N/A"}
              value={interMax}
              onChange={(e) => setInterMax(e.target.value)}
              style={inputStyle(labelFontSizeEm)}
            />
            <span style={{ fontSize: smallTextFontSizeEm, color: "#64748b" }}>
              {interMax !== "" ? formatBpHelper(interMax) : isValidVal(defaultCutoffs?.interMax) ? `Default: ${formatBpHelper(defaultCutoffs.interMax)}` : "End of intermediate zone"}
            </span>
          </div>

          {/* Path Min */}
          <div style={{ display: "flex", flexDirection: "column", gap: "0.35em" }}>
            <label style={{ fontSize: labelFontSizeEm, fontWeight: "600", color: "#334155" }}>
              Pathogenic Min (Units)
            </label>
            <input
              type="number"
              placeholder={isValidVal(defaultCutoffs?.pathMin) ? `Default: ${defaultCutoffs.pathMin}` : "N/A"}
              value={pathMin}
              onChange={(e) => setPathMin(e.target.value)}
              style={inputStyle(labelFontSizeEm)}
            />
            <span style={{ fontSize: smallTextFontSizeEm, color: "#64748b" }}>
              {pathMin !== "" ? formatBpHelper(pathMin) : isValidVal(defaultCutoffs?.pathMin) ? `Default: ${formatBpHelper(defaultCutoffs.pathMin)}` : "≥ threshold is Pathogenic"}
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
                  <strong>{mName}</strong>: Benign Max: {rules.benignMax ?? "N/A"}, Inter: {rules.interMin ?? "N/A"}-{rules.interMax ?? "N/A"}, Path Min: {rules.pathMin ?? "N/A"}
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