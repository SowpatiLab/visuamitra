import React, { useState, useRef, useEffect } from "react";

export default function OverviewControlBar({
  metadataCount,
  fileName,
  onRemoveMetadata,
  fileInputRef,
  handleFileUpload,
  selectedCategory,
  setSelectedCategory,
  availableCategories,
  subTitleFontSizeEm,
  metaFontSizeEm,
  legendFontSizeEm
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const dropdownRef = useRef(null);

  // Close popover when clicking outside
  useEffect(() => {
    if (!menuOpen) return;
    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [menuOpen]);

  const isReadWiseMode = availableCategories.includes("Haplotype");

  const handlePrimaryButtonClick = () => {
    if (metadataCount > 0) {
      setMenuOpen((prev) => !prev);
    } else {
      fileInputRef.current?.click();
    }
  };

  const handleRemoveClick = () => {
    setMenuOpen(false);
    if (onRemoveMetadata) onRemoveMetadata();
  };

  const handleReplaceClick = () => {
    setMenuOpen(false);
    fileInputRef.current?.click();
  };

  return (
    <div
      style={{
        borderBottom: "0.0625em solid #f0f0f0",
        paddingBottom: "1em",
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        flexWrap: "wrap",
        gap: "1em"
      }}
    >
      <div>
        <div style={{ fontSize: subTitleFontSizeEm, color: "#1e293b", fontWeight: "700" }}>
          {isReadWiseMode ? "Cross-read statistics" : "Cross-sample-wide statistics"}
        </div>
        {!isReadWiseMode && (
          <div style={{ fontSize: metaFontSizeEm, color: "#64748b", marginTop: "0.2em" }}>
            {metadataCount > 0
              ? `Custom metadata active across loci (${metadataCount} sample entries)`
              : "Upload CSV/TSV metadata to classify cohort data"}
          </div>
        )}
      </div>

      <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: "1em" }}>
        {!isReadWiseMode && (
          <>
            {/* Single Upload / Uploaded Status Button + Popover */}
            <div ref={dropdownRef} style={{ position: "relative", display: "inline-block" }}>
              <button
                type="button"
                onClick={handlePrimaryButtonClick}
                style={{
                  padding: "0.45em 0.85em",
                  background: "#328547",
                  color: "#ffffff",
                  border: "0.0625em solid #328547",
                  borderRadius: "0.375em",
                  cursor: "pointer",
                  fontWeight: "600",
                  fontSize: legendFontSizeEm,
                  display: "flex",
                  alignItems: "center",
                  gap: "0.45em",
                  boxShadow: "0 1px 2px rgba(0,0,0,0.08)"
                }}
              >
                {metadataCount > 0 ? (
                  <>
                    <span>✓ TSV Uploaded</span>
                    <span style={{ fontSize: "0.8em", opacity: 0.9 }}>{menuOpen ? "▴" : "▾"}</span>
                  </>
                ) : (
                  <>
                    <span>📁 Upload Metadata (TSV)</span>
                  </>
                )}
              </button>

              {/* Dropdown Card Showing File Name + Remove Cross Button */}
              {metadataCount > 0 && menuOpen && (
                <div
                  style={{
                    position: "absolute",
                    top: "calc(100% + 0.4em)",
                    right: 0,
                    minWidth: "16em",
                    background: "#ffffff",
                    border: "0.0625em solid #e2e8f0",
                    borderRadius: "0.5em",
                    boxShadow: "0 6px 18px rgba(15, 23, 42, 0.12)",
                    padding: "0.65em 0.85em",
                    zIndex: 60,
                    display: "flex",
                    flexDirection: "column",
                    gap: "0.55em"
                  }}
                >
                  {/* File name + Remove cross button row */}
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "0.75em"
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: "0.75em",
                          fontWeight: "700",
                          textTransform: "uppercase",
                          letterSpacing: "0.04em",
                          color: "#64748b"
                        }}
                      >
                        Uploaded File
                      </div>
                      <div
                        title={fileName || "metadata.tsv"}
                        style={{
                          fontSize: legendFontSizeEm,
                          fontWeight: "600",
                          color: "#0f172a",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          maxWidth: "14em"
                        }}
                      >
                        {fileName || "metadata.tsv"}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleRemoveClick}
                      title="Remove TSV file"
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "0.25em",
                        padding: "0.3em 0.55em",
                        background: "#fef2f2",
                        color: "#dc2626",
                        border: "0.0625em solid #fecaca",
                        borderRadius: "0.35em",
                        cursor: "pointer",
                        fontSize: "0.85em",
                        fontWeight: "700",
                        flexShrink: 0
                      }}
                    >
                      <span>✕</span>
                      <span>Remove</span>
                    </button>
                  </div>

                  {/* Optional quick replace link */}
                  <div style={{ borderTop: "0.0625em solid #f1f5f9", paddingTop: "0.45em" }}>
                    <button
                      type="button"
                      onClick={handleReplaceClick}
                      style={{
                        background: "none",
                        border: "none",
                        padding: 0,
                        color: "#328547",
                        fontSize: "0.85em",
                        fontWeight: "600",
                        cursor: "pointer"
                      }}
                    >
                      ↻ Upload a different file
                    </button>
                  </div>
                </div>
              )}
            </div>

            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileUpload}
              accept=".csv,.tsv,.txt,.ped"
              style={{ display: "none" }}
            />
          </>
        )}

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
            {!availableCategories.includes("Haplotype") && (
              <option value="AlleleType">Allele Index (Default)</option>
            )}
            {availableCategories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );
}