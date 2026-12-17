import React from "react";
import { useNavigate } from "react-router-dom";
import GenomicLocationPicker from "../GenomicLocationPicker";

export default function NavigationControls({
  onPrev,
  onNext,
  hasNext,
  rows,
  selectedIdx,
  onSelect,
  onOpenSettings,
  settingsPanel,
  baseFontSize = 13,
  theme = "light"
}) {
  const navigate = useNavigate();
  const isNextDisabled = hasNext !== undefined ? !hasNext : (!rows || selectedIdx >= rows.length - 1);
  
  return (
    <div
      style={{
        ...navWrapperStyle,
        fontSize: `${baseFontSize}px`,
        background: theme === "dark" ? "#111" : "#fafafa",
      }}
    >
      {/* Left: Back to Upload */}
      <button
        onClick={() => navigate("/upload")}
        style={{ ...backBtnStyle, fontSize: `${baseFontSize}px` }}
        //onMouseEnter={(e) => (e.currentTarget.style.background = "#eaf3ec")}
        //onMouseLeave={(e) => (e.currentTarget.style.background = "#fff")}
      >
        ← Back to Upload
      </button>

      {/* Center: Locus Navigation */}
      <div style={{ display: "flex", alignItems: "center", gap: "0.75em", flexGrow: 1, justifyContent: "center" }}>
        <span
          style={{
            fontSize: "0.85em",
            fontWeight: "700",
            letterSpacing: "0.05em",
            textTransform: "uppercase",
            color: "#64748b",
            paddingRight: "0.65em",
            marginRight: "0.15em",
            borderRight: "1px solid #cbd5e1"
          }}
        >
          Locus
        </span>
        <button 
          onClick={onPrev} 
          disabled={selectedIdx <= 0}
          style={{ ...btnStyle, fontSize: `${baseFontSize}px`, opacity: selectedIdx <= 0 ? 0.45 : 1,
                  cursor: selectedIdx <= 0 ? "not-allowed" : "pointer" }}>
          ⟵ Previous
        </button>

        <GenomicLocationPicker 
          rows={rows} 
          selectedIdx={selectedIdx} 
          onSelect={onSelect} 
          baseFontSize={baseFontSize} 
        />

        <button 
          onClick={onNext}
          disabled={isNextDisabled}
          style={{ ...btnStyle, fontSize: `${baseFontSize}px`,
                  opacity: isNextDisabled ? 0.45 : 1,
                  cursor: isNextDisabled ? "not-allowed" : "pointer"
           }}>
          Next ⟶
        </button>
      </div>

      {/* Right: View / Settings */}
      <div style={{ position: "relative", marginLeft: "1.25em", display: "inline-block" }}>
        <button
          onClick={onOpenSettings}
          style={{ ...settingsBtnStyle, marginLeft: 0, fontSize: `${baseFontSize}px` }}
        >
          ⚙ View
        </button>
        {settingsPanel}
      </div>
    </div>
  );
}

const navWrapperStyle = {
  display: "flex", 
  alignItems: "center", 
  justifyContent: "space-between", 
  width: "100%", 
  maxWidth: "77.5em", 
  margin: "0.625em 0",
  padding: "0 0.625em"
};

const btnStyle = {
  padding: "0.375em 0.75em",
  fontWeight: "600",
  cursor: "pointer",
  border: "0.0625em solid #328547",
  borderRadius: "0.375em",
  background: "#328547",
  color: "#ffffff",
  transition: "all 0.2s",
  boxShadow: "0 0.0625em 0.125em rgba(0,0,0,0.05)"
};

const settingsBtnStyle = {
  padding: "0.375em 0.75em",
  fontWeight: "600",
  cursor: "pointer",
  border: "0.0625em solid #328547",
  borderRadius: "0.375em",
  background: "#328547",
  color: "#eaf3ec",
  marginLeft: "1.25em",
  transition: "all 0.2s"
};

const backBtnStyle = {
  padding: "0.375em 0.75em",
  fontWeight: "600",
  cursor: "pointer",
  border: "0.0625em solid #328547",
  borderRadius: "0.375em",
  background: "#328547",
  color: "#eaf3ec",
  marginRight: "1.25em",
  transition: "all 0.2s",
  //whiteSpace: "nowrap"
};