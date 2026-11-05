import React from "react";

export default function OverviewControlBar({
  metadataCount,
  fileInputRef,
  handleFileUpload,
  selectedCategory,
  setSelectedCategory,
  availableCategories,
  subTitleFontSizeEm,
  metaFontSizeEm,
  legendFontSizeEm
}) {
  return (
    <div style={{ borderBottom: "0.0625em solid #f0f0f0", paddingBottom: "1em", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "1em" }}>
      <div>
        <div style={{ fontSize: subTitleFontSizeEm, color: "#1e293b", fontWeight: "700" }}>
          Cross-sample-wide statistics
        </div>
        <div style={{ fontSize: metaFontSizeEm, color: "#64748b", marginTop: "0.2em" }}>
          {metadataCount > 0 
            ? `✓ Custom metadata attached (${metadataCount} samples)` 
            : "Upload CSV/TSV metadata to classify cohort data"}
        </div>
      </div>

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
  );
}