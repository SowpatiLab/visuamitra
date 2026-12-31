import React from "react";
import { FloatingPortal } from "@floating-ui/react";

export default function OverviewTooltip({
  isOpen,
  activePt,
  selectedCategory,
  isReadWise = false,
  floatingRef,
  floatingStyles,
  getFloatingProps
}) {
  if (!isOpen || !activePt) return null;

  if (activePt.type === "motif") {
    return (
      <div
        ref={floatingRef}
        style={{
          ...floatingStyles,
          // use the same dark card / padding / borderRadius / zIndex as your main tooltip container
          background: "#0f172a",
          color: "#f8fafc",
          padding: "0.5em 0.75em",
          borderRadius: "0.375em",
          fontSize: "0.85em",
          boxShadow: "0 4px 12px rgba(0,0,0,0.2)",
          maxWidth: "24em",
          wordBreak: "break-all",
          zIndex: 1000,
          pointerEvents: "none"
        }}
        {...getFloatingProps()}
      >
        <div style={{ fontWeight: "700", marginBottom: "0.2em", color: "#94a3b8", fontSize: "0.85em" }}>
          Full Motif ({activePt.motif.length} bp)
        </div>
        <div style={{ fontFamily: "monospace", letterSpacing: "0.03em" }}>
          {activePt.motif}
        </div>
      </div>
    );
  }

  return (
    <FloatingPortal>
      <div
        ref={floatingRef}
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
          minWidth: "180px",
          maxWidth: "320px"
        }}
        {...getFloatingProps()}
      >
        <div style={{ fontWeight: "700", color: "#38bdf8", borderBottom: "1px solid rgba(255, 255, 255, 0.15)", paddingBottom: "0.3em" }}>
          {activePt.fullName}
        </div>
        
        <div style={{ display: "grid", gridTemplateColumns: "auto auto", gap: "0.2em 0.8em" }}>
          {!isReadWise && (
            <>
              <span style={{ color: "#94a3b8" }}>Allele Type:</span>
              <span style={{ fontWeight: "600" }}>{activePt.alleleType}</span>
            </>
          )}

          <span style={{ color: "#94a3b8" }}>{isReadWise ? "Read Length:" : "Allele Length:"}</span>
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
              <div key={k} style={{ display: "flex", justifyContent: "space-between", gap: "0.75em", fontSize: "0.95em" }}>
                <span style={{ color: "#94a3b8", flexShrink: 0 }}>{k}:</span>
                <span style={{ textAlign: "right", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={v}>
                  {v}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </FloatingPortal>
  );
}