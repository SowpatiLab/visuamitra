import React, { useState, useRef, useEffect, useMemo } from "react";

const MAX_VISIBLE = 100;

function highlightMatch(text, query) {
  if (!query) return text;

  const t = text.toLowerCase();
  const q = query.toLowerCase();
  const idx = t.indexOf(q);

  if (idx === -1) return text;

  return (
    <>
      {text.slice(0, idx)}
      <strong>{text.slice(idx, idx + query.length)}</strong>
      {text.slice(idx + query.length)}
    </>
  );
}

export default function GenomicLocationPicker({
  rows,
  selectedIdx,
  onSelect,
  baseFontSize = 13
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const ref = useRef(null);

  /* Close on outside click */
  useEffect(() => {
    const handler = (e) => {
      if (ref.current && !ref.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  /* Build search index once per rows change (keeps original idx, avoids O(n²) findIndex) */
  const indexedRows = useMemo(() => {
    if (!rows || !rows.length) return [];
    const out = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (!r || !r.Chrom || r.Chrom === "Chrom" || r.Start === "Start") continue;
      const label = `${r.Chrom}:${r.Start}-${r.End}`;
      out.push({ idx: i, label, lower: label.toLowerCase() });
    }
    return out;
  }, [rows]);

  /* Filter across all loci, slice rendered list to MAX_VISIBLE */
  const { visibleMatches, totalMatches } = useMemo(() => {
    const trimmed = query.trim().toLowerCase();

    if (!trimmed) {
      return {
        visibleMatches: indexedRows.slice(0, MAX_VISIBLE),
        totalMatches: indexedRows.length
      };
    }

    const matches = [];
    let count = 0;
    for (let i = 0; i < indexedRows.length; i++) {
      const item = indexedRows[i];
      if (item.lower.includes(trimmed)) {
        count++;
        if (matches.length < MAX_VISIBLE) {
          matches.push(item);
        }
      }
    }
    return { visibleMatches: matches, totalMatches: count };
  }, [indexedRows, query]);

  const selectedRow = rows && selectedIdx != null ? rows[selectedIdx] : null;
  const isValidData =
    selectedRow &&
    typeof selectedRow === "object" &&
    selectedRow.Chrom &&
    selectedRow.Chrom !== "Chrom";

  const selectedLabel = isValidData
    ? `${selectedRow.Chrom}:${selectedRow.Start}-${selectedRow.End}`
    : "Select Locus...";

  const handleSelect = (originalIdx) => {
    onSelect(originalIdx);
    setQuery("");
    setOpen(false);
  };

  return (
    <div
      ref={ref}
      style={{
        position: "relative",
        width: "21.5em",
        fontSize: `${baseFontSize}px`
      }}
    >
      {/* Input wrapper */}
      <div
        style={{
          border: "0.0625em solid #aaa",
          borderRadius: "0.25em",
          padding: "0.375em 0.5em",
          display: "flex",
          alignItems: "center",
          background: "#fff",
          cursor: "text"
        }}
        onClick={() => setOpen(true)}
      >
        <input
          value={open ? query : selectedLabel}
          placeholder="Search location (e.g. chr1:12345)"
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && visibleMatches.length > 0) {
              e.preventDefault();
              handleSelect(visibleMatches[0].idx);
            } else if (e.key === "Escape") {
              setOpen(false);
            }
          }}
          style={{
            border: "none",
            outline: "none",
            flex: 1,
            fontSize: `${baseFontSize}px`,
            background: "transparent",
            color: "inherit"
          }}
        />
      </div>

      {/* Dropdown */}
      {open && (
        <div
          style={{
            position: "absolute",
            top: "100%",
            left: 0,
            right: 0,
            maxHeight: "15em",
            overflowY: "auto",
            border: "0.0625em solid #aaa",
            borderRadius: "0 0 0.25em 0.25em",
            background: "#fff",
            zIndex: 1000,
            fontSize: `${baseFontSize}px`,
            boxShadow: "0 0.25em 0.5em rgba(0,0,0,0.12)"
          }}
        >
          {visibleMatches.length === 0 ? (
            <div style={{ padding: "0.5em", color: "#999", fontSize: `${baseFontSize}px` }}>
              Not found
            </div>
          ) : (
            <>
              {visibleMatches.map((item) => (
                <div
                  key={item.idx}
                  onClick={() => handleSelect(item.idx)}
                  style={{
                    padding: "0.3125em 0.5em",
                    cursor: "pointer",
                    fontSize: `${baseFontSize}px`,
                    background: item.idx === selectedIdx ? "#eef" : "transparent"
                  }}
                >
                  {highlightMatch(item.label, query.trim())}
                </div>
              ))}

              {totalMatches > MAX_VISIBLE && (
                <div
                  style={{
                    padding: "0.4em 0.5em",
                    fontSize: "0.85em",
                    color: "#64748b",
                    background: "#f8fafc",
                    borderTop: "1px solid #e2e8f0",
                    position: "sticky",
                    bottom: 0
                  }}
                >
                  Showing {MAX_VISIBLE} of {totalMatches.toLocaleString()} loci 
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}