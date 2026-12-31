import React, { useState, useRef, useEffect } from "react";
import { Download, ChevronDown, Check } from "lucide-react";
import html2canvas from "html2canvas";
import faviconAsset from '../assets/favicon.png';

const WATERMARK_OPACITY = 0.75; 

export default function DownloadManager({ 
  visualizerRef, 
  legendRef, 
  metadataRef, 
  titleRef,  
  headerLegendRef,
  viewMode, 
  chrom, 
  start,
  isExporting,      
  setIsExporting,
  totalReadsCount = 0,
  displayedReadsCount = 0,
  onToggleExportAllReads
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [options, setOptions] = useState({
    includeLegend: true,
    includeMetadata: false,
    includeAllReads: false,
    format: "png" 
  });

  const menuRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setIsOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // HELPER UTILITY: Generates a valid, uncorrupted base64 data stream at download runtime
  const convertAssetToBase64 = (url) => {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = "anonymous"; 
      img.src = url;
      img.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0);
        resolve(canvas.toDataURL("image/png"));
      };
      img.onerror = (err) => reject(err);
    });
  };

  const handleStartDownload = async () => {
    if (!visualizerRef.current?.querySelector("svg")) {
      alert("Plot not found.");
      return;
    }

    setIsExporting(true);
    if (options.includeAllReads && onToggleExportAllReads) {
      onToggleExportAllReads(true);
      await new Promise((resolve) => setTimeout(resolve, 180));
    } else {
      await new Promise((resolve) => setTimeout(resolve, 120));
    }

    const svgElement = visualizerRef.current?.querySelector("svg");
    if (!svgElement) {
      if (options.includeAllReads && onToggleExportAllReads) onToggleExportAllReads(false);
      setIsExporting(false);
      alert("Plot not found.");
      return;
    }

    let originalWidth = "";
    let originalOverflow = "";

    try {
      // DYNAMIC ASSET CONVERSION
      // Compiles the valid full binary string before entering layout steps
      const realLogoData = await convertAssetToBase64(faviconAsset);

      const metadataElement = metadataRef.current;
      const padding = 24;
      
      if (options.includeLegend && legendRef.current) {
        originalWidth = legendRef.current.style.width;
        originalOverflow = legendRef.current.style.overflow;
        legendRef.current.style.width = "auto";
        legendRef.current.style.overflow = "visible";
      }

      const rawSvgWidth = parseFloat(svgElement.getAttribute("width")) || svgElement.viewBox.baseVal.width || 800;
      const rawSvgHeight = parseFloat(svgElement.getAttribute("height")) || svgElement.viewBox.baseVal.height || 600;

      const rawTitleElement = titleRef?.current || null;
      const shouldDrawTitle =
        rawTitleElement &&
        !(options.includeMetadata && metadataElement && metadataElement.contains(rawTitleElement));

      const metaRect = options.includeMetadata && metadataElement ? metadataElement.getBoundingClientRect() : { width: 0, height: 0 };
      const titleRect = shouldDrawTitle ? rawTitleElement.getBoundingClientRect() : { width: 0, height: 0 };
      const headerLegendElement = options.includeLegend ? headerLegendRef?.current || null : null;
      const headerLegendRect = headerLegendElement ? headerLegendElement.getBoundingClientRect() : { width: 0, height: 0 };
      const legendRect = options.includeLegend ? legendRef.current?.getBoundingClientRect() : { width: 0, height: 0 };

      const currentFont = window.getComputedStyle(visualizerRef.current).fontFamily;
      
      const svgClone = svgElement.cloneNode(true);
      svgClone.style.fontFamily = currentFont;
      svgClone.style.width = `${rawSvgWidth}px`;
      svgClone.style.height = `${rawSvgHeight}px`;
      svgClone.style.transform = "none"; 

      svgClone.querySelectorAll("text").forEach(text => {
          text.setAttribute("font-family", currentFont);
          const computedStyle = window.getComputedStyle(text);
          text.setAttribute("fill", computedStyle.fill);
      });

      let totalWidth = rawSvgWidth + padding * 2;
      if (options.includeLegend) totalWidth += legendRect.width + padding + 16;

      let totalHeight = titleRect.height + headerLegendRect.height + Math.max(rawSvgHeight, legendRect.height) + (padding * 2);
      if (options.includeMetadata && metaRect.height > 0) totalHeight += metaRect.height + padding * 1.25;
      if (headerLegendRect.height > 0) totalHeight += padding * 0.75;
      totalHeight += padding;

      const metaX = (totalWidth - metaRect.width) / 2;
      const headerLegendX = padding + (rawSvgWidth - headerLegendRect.width) / 2;

      const logoSize = 48;
      const logoXPosition = totalWidth - logoSize - padding;
      const logoYPosition = totalHeight - logoSize - padding;

      // SVG FORMAT PATH 
      if (options.format === "svg") {
          const masterSvg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
          masterSvg.setAttribute("width", totalWidth);
          masterSvg.setAttribute("height", totalHeight);
          masterSvg.setAttribute("viewBox", `0 0 ${totalWidth} ${totalHeight}`);
          masterSvg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
          masterSvg.setAttribute("xmlns:xlink", "http://www.w3.org/1999/xlink");
          masterSvg.style.fontFamily = currentFont;

          // Background Canvas Plate
          const bgRect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
          bgRect.setAttribute("width", "100%");
          bgRect.setAttribute("height", "100%");
          bgRect.setAttribute("fill", "#ffffff");
          masterSvg.appendChild(bgRect); 

          let currentY = padding;

          if (options.includeMetadata && metadataElement) {
              const metaCanvas = await html2canvas(metadataElement, { scale: 2, backgroundColor: "#ffffff" });
              const metaDataUrl = metaCanvas.toDataURL("image/png");

              const svgMetaImage = document.createElementNS("http://www.w3.org/2000/svg", "image");
              svgMetaImage.setAttributeNS("http://www.w3.org/1999/xlink", "href", metaDataUrl);
              svgMetaImage.setAttribute("x", metaX);
              svgMetaImage.setAttribute("y", currentY);
              svgMetaImage.setAttribute("width", metaRect.width);
              svgMetaImage.setAttribute("height", metaRect.height);

              masterSvg.appendChild(svgMetaImage);
              currentY += metaRect.height + padding * 1.25;
          }

          if (shouldDrawTitle) {
              const titleCanvas = await html2canvas(rawTitleElement, { scale: 2, backgroundColor: "#ffffff" });
              const titleDataUrl = titleCanvas.toDataURL("image/png");

              const svgTitleImage = document.createElementNS("http://www.w3.org/2000/svg", "image");
              svgTitleImage.setAttributeNS("http://www.w3.org/1999/xlink", "href", titleDataUrl);
              svgTitleImage.setAttribute("x", padding);
              svgTitleImage.setAttribute("y", currentY);
              svgTitleImage.setAttribute("width", titleRect.width);
              svgTitleImage.setAttribute("height", titleRect.height);

              masterSvg.appendChild(svgTitleImage);
              currentY += titleRect.height + padding;
          }

          if (headerLegendElement) {
              const hLegCanvas = await html2canvas(headerLegendElement, { scale: 2, backgroundColor: "#ffffff" });
              const hLegDataUrl = hLegCanvas.toDataURL("image/png");

              const svgHLegImage = document.createElementNS("http://www.w3.org/2000/svg", "image");
              svgHLegImage.setAttributeNS("http://www.w3.org/1999/xlink", "href", hLegDataUrl);
              svgHLegImage.setAttribute("x", headerLegendX);
              svgHLegImage.setAttribute("y", currentY);
              svgHLegImage.setAttribute("width", headerLegendRect.width);
              svgHLegImage.setAttribute("height", headerLegendRect.height);

              masterSvg.appendChild(svgHLegImage);
              currentY += headerLegendRect.height + padding * 0.75;
          }

          svgClone.setAttribute("x", padding);
          svgClone.setAttribute("y", currentY);
          masterSvg.appendChild(svgClone);

          if (options.includeLegend && legendRef.current) {
              const legCanvas = await html2canvas(legendRef.current, { 
                scale: 2, 
                backgroundColor: "#ffffff",
                width: legendRect.width 
              });
              const legDataUrl = legCanvas.toDataURL("image/png");

              const svgLegendImage = document.createElementNS("http://www.w3.org/2000/svg", "image");
              svgLegendImage.setAttributeNS("http://www.w3.org/1999/xlink", "href", legDataUrl);
              svgLegendImage.setAttribute("x", rawSvgWidth + padding * 2);
              svgLegendImage.setAttribute("y", currentY);
              svgLegendImage.setAttribute("width", legendRect.width); 
              svgLegendImage.setAttribute("height", legendRect.height);

              masterSvg.appendChild(svgLegendImage);
          }

          // INJECT BASE64 LOGO
          const svgLogoImage = document.createElementNS("http://www.w3.org/2000/svg", "image");
          svgLogoImage.setAttributeNS("http://www.w3.org/1999/xlink", "href", realLogoData);
          svgLogoImage.setAttribute("x", logoXPosition);
          svgLogoImage.setAttribute("y", logoYPosition);
          svgLogoImage.setAttribute("width", logoSize);
          svgLogoImage.setAttribute("height", logoSize);
          svgLogoImage.setAttribute("opacity", WATERMARK_OPACITY);
          masterSvg.appendChild(svgLogoImage);

          const serializer = new XMLSerializer();
          let source = serializer.serializeToString(masterSvg);
          if (!source.startsWith('<?xml')) {
              source = '<?xml version="1.0" standalone="no"?>\r\n' + source;
          }

          const url = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(source);
          const link = document.createElement("a");
          link.href = url;
          link.download = `visuamitra_${chrom}_${start}_${viewMode}.svg`;
          link.click();
          
          setIsOpen(false);
          return; 
      }

      // PNG/JPEG FORMAT PATH 
      const scale = 2;
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");

      canvas.width = totalWidth * scale;
      canvas.height = totalHeight * scale;
      ctx.scale(scale, scale);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, totalWidth, totalHeight);

      let currentY = padding;      

      if (options.includeMetadata && metadataElement) {
        const metaCanvas = await html2canvas(metadataElement, { scale: scale, backgroundColor: "#ffffff" });
        ctx.drawImage(metaCanvas, metaX, currentY, metaRect.width, metaRect.height);
        currentY += metaRect.height + padding * 1.25;
      }

      if (shouldDrawTitle) {
        const titleCanvas = await html2canvas(rawTitleElement, { scale: scale, backgroundColor: "#ffffff" });
        ctx.drawImage(titleCanvas, padding, currentY, titleRect.width, titleRect.height);
        currentY += titleRect.height + padding;
      }

      if (headerLegendElement) {
        const hLegCanvas = await html2canvas(headerLegendElement, { scale: scale, backgroundColor: "#ffffff" });
        ctx.drawImage(hLegCanvas, headerLegendX, currentY, headerLegendRect.width, headerLegendRect.height);
        currentY += headerLegendRect.height + padding * 0.75;
      }

      const svgData = new XMLSerializer().serializeToString(svgClone);
      const svgBlob = new Blob([svgData], { type: "image/svg+xml;charset=utf-8" });
      const url = URL.createObjectURL(svgBlob);
      const img = new Image();
      img.src = url;

      await new Promise((resolve) => {
        img.onload = () => {
          ctx.drawImage(img, padding, currentY, rawSvgWidth, rawSvgHeight);
          URL.revokeObjectURL(url);
          resolve();
        };
      });

      if (options.includeLegend && legendRef.current) {
        const legCanvas = await html2canvas(legendRef.current, { 
          scale: scale, 
          backgroundColor: "#ffffff",
          width: legendRect.width 
        });
        ctx.drawImage(legCanvas, rawSvgWidth + padding * 2, currentY, legendRect.width, legendRect.height);
      }

      // Render logo onto canvas
      const logoImg = new Image();
      logoImg.src = realLogoData;
      await new Promise((resolve) => {
        logoImg.onload = () => {
          ctx.save();
          ctx.globalAlpha = WATERMARK_OPACITY;
          ctx.drawImage(logoImg, logoXPosition, logoYPosition, logoSize, logoSize);
          ctx.restore();
          resolve();
        };
      });

      const link = document.createElement("a");
      link.download = `visuamitra_${chrom}_${start}_${viewMode}.${options.format}`;
      link.href = canvas.toDataURL(`image/${options.format === 'jpeg' ? 'jpeg' : 'png'}`, 1.0);
      link.click();

      setIsOpen(false);
    } catch (err) {
      console.error("Export Error:", err);
    } finally {
      if (options.includeLegend && legendRef.current) {
        legendRef.current.style.width = originalWidth;
        legendRef.current.style.overflow = originalOverflow;
      }
      if (options.includeAllReads && onToggleExportAllReads) {
        onToggleExportAllReads(false);
      }
      setIsExporting(false);
    }
  };

  return (
    <div style={{ position: "relative" }} ref={menuRef}>
      <button onClick={() => setIsOpen(!isOpen)} style={mainButtonStyle}>
        <Download size={16} />
        Download
        <ChevronDown size={14} style={{ marginLeft: "0.25em", transform: isOpen ? "rotate(180deg)" : "none" }} />
      </button>

      {isOpen && (
        <div style={cardStyle}>
          <h4 style={{ margin: "0 0 0.75em 0", fontSize: "0.875rem", color: "#333" }}>Download Options</h4>
          
          <div style={sectionLabelStyle}>INCLUDE CONTENT</div>
          <div style={{ ...optionGroupStyle, flexWrap: "wrap" }}>
            <button 
              style={options.includeLegend ? activeSubStyle : inactiveSubStyle}
              onClick={() => setOptions({...options, includeLegend: !options.includeLegend})}
            >
              {options.includeLegend && <Check size={12} />} Legend
            </button>
            <button 
              style={options.includeMetadata ? activeSubStyle : inactiveSubStyle}
              onClick={() => setOptions({...options, includeMetadata: !options.includeMetadata})}
            >
              {options.includeMetadata && <Check size={12} />} Metadata
            </button>
            {totalReadsCount > displayedReadsCount && (
              <button
                style={{ ...(options.includeAllReads ? activeSubStyle : inactiveSubStyle), flex: "1 1 100%" }}
                onClick={() => setOptions({ ...options, includeAllReads: !options.includeAllReads })}
                title={`Export all ${totalReadsCount} reads instead of only ${displayedReadsCount}`}
              >
                {options.includeAllReads && <Check size={12} />} All Reads ({totalReadsCount})
              </button>
            )}
          </div>

          <div style={sectionLabelStyle}>FILE FORMAT</div>
          <div style={optionGroupStyle}>
            <button 
                style={options.format === "svg" ? activeSubStyle : inactiveSubStyle}
                onClick={() => setOptions({...options, format: "svg"})}
            >
                SVG
            </button>
            <button 
              style={options.format === "png" ? activeSubStyle : inactiveSubStyle}
              onClick={() => setOptions({...options, format: "png"})}
            >
              PNG
            </button>
            <button 
              style={options.format === "jpeg" ? activeSubStyle : inactiveSubStyle}
              onClick={() => setOptions({...options, format: "jpeg"})}
            >
              JPEG
            </button>
          </div>

          <hr style={{ border: "0", borderTop: "0.0625em solid #eee", margin: "0.75em 0" }} />

          <button 
            onClick={handleStartDownload}
            disabled={isExporting}
            style={confirmButtonStyle}
          >
            {isExporting ? "Processing..." : `Download ${options.format.toUpperCase()}`}
          </button>
        </div>
      )}
    </div>
  );
}

// UI STYLES (CONVERTED TO RELATIVE UNITS)
const mainButtonStyle = { display: "flex", alignItems: "center", gap: "0.5em", padding: "0.625em 1.25em", background: "#328547", color: "white", border: "none", borderRadius: "0.5em", cursor: "pointer", fontWeight: "600", fontSize: "0.875rem", boxShadow: "0 0.25em 0.375em rgba(0,0,0,0.1)" };
const cardStyle = { position: "absolute", bottom: "110%", right: 0, width: "16.25em", background: "white", padding: "1em", borderRadius: "0.75em", boxShadow: "0 0.625em 1.5625em rgba(0,0,0,0.15)", border: "0.0625em solid #ddd", zIndex: 1000, textAlign: "left" };
const sectionLabelStyle = { fontSize: "0.625rem", fontWeight: "bold", color: "#888", letterSpacing: "0.03125em", marginBottom: "0.375em", marginTop: "0.625em" };
const optionGroupStyle = { display: "flex", gap: "0.5em", marginBottom: "0.5em" };
const activeSubStyle = { flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: "0.25em", padding: "0.375em", fontSize: "0.75rem", background: "#e8f5e9", color: "#2e7d32", border: "0.0625em solid #2e7d32", borderRadius: "0.375em", cursor: "pointer", fontWeight: "600" };
const inactiveSubStyle = { flex: 1, padding: "0.375em", fontSize: "0.75rem", background: "#f5f5f5", color: "#666", border: "0.0625em solid #ddd", borderRadius: "0.375em", cursor: "pointer" };
const confirmButtonStyle = { width: "100%", padding: "0.625em", background: "#333", color: "white", border: "none", borderRadius: "0.375em", cursor: "pointer", fontWeight: "bold" };