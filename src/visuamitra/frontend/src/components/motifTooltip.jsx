import React, { useState } from "react";

export default function Tooltip({ text, subtitle, footer, children }) {
  const [coords, setCoords] = useState(null);

  const handleMouseMove = (e) => {
    setCoords({ x: e.clientX, y: e.clientY });
  };

  const handleMouseLeave = () => {
    setCoords(null);
  };

  return (
    <span
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      style={{ display: "inline-block" }}
    >
      {children}

      {coords && (text || subtitle || footer) && (
        <div
          style={{
            position: "fixed",
            left: coords.x + 12,
            top: coords.y + 12,
            background: "rgba(17, 24, 39, 0.94)",
            color: "#fff",
            padding: "7px 11px",
            borderRadius: "6px",
            fontSize: "12px",
            lineHeight: "1.45",
            fontFamily: "inherit",
            pointerEvents: "none",
            zIndex: 9999,
            maxWidth: "360px",
            wordBreak: "break-all",
            boxShadow: "0 4px 12px rgba(0,0,0,0.22)"
          }}
        >
          {text && (
            <div
              style={{
                fontWeight: "700",
                borderBottom: subtitle || footer ? "1px solid rgba(255,255,255,0.2)" : "none",
                paddingBottom: subtitle || footer ? "3px" : 0,
                marginBottom: subtitle || footer ? "3px" : 0
              }}
            >
              {text}
            </div>
          )}

          {subtitle && <div>{subtitle}</div>}

          {footer && (
            <div style={{ fontSize: "11px", color: "#cbd5e1", marginTop: "4px" }}>
              {footer}
            </div>
          )}
        </div>
      )}
    </span>
  );
}