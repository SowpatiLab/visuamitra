import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { parseTSV } from "../utils/parseTSV";
import strchiveCutoffs from "../assets/strchive_cutoffs.json";

const extractMetadataAndClean = (text, setMethThreshold, setAvailableSamples, setRefGenome) => {
  if (!text) return "";

  const lines = text.split(/\r?\n/);

  const filteredLines = lines.filter(line => {
    const trimmed = line.trim();
    if (!trimmed) return false;

    if (trimmed.startsWith("#") && !trimmed.startsWith("##")) return true;

    if (trimmed.startsWith("##METADATA")) {
      const parts = trimmed.split("\t");
      if (parts.length > 1) setMethThreshold(parts[1]);
      return false;
    }

    if (trimmed.startsWith("##REF_GENOME")) {
      const parts = trimmed.split("\t");
      if (parts.length > 1) {
        setRefGenome(parts[1].trim());
      }
      return false;
    }

    if (trimmed.startsWith("##")) return false;

    return true;
  });

  return filteredLines.join("\n");
};

export function useVisuaMiTRaLogic(vcfFile, tbiFile, initialState, viewMode = "decomposition") {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [pages, setPages] = useState(() => {
    if (!initialState?.tsvText) return [];
    const cleanText = extractMetadataAndClean(
      initialState.tsvText,
      () => {},
      () => {},
      () => {}
    );
    const parsed = parseTSV(cleanText).filter(r => r && r.Chrom !== "Chrom");
    return parsed.length > 0 ? [parsed] : [];
  });
  const [cursorHistory, setCursorHistory] = useState([null, initialState?.lastCursor || null]);
  const [currentPageIndex, setCurrentPageIndex] = useState(0);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [availableSamples, setAvailableSamples] = useState(initialState?.allSamples || []);
  const [availableChroms, setAvailableChroms] = useState(initialState?.contigs || []);
  const [isMetadataExpanded, setIsMetadataExpanded] = useState(false);

  const initialIndices = useMemo(() => {
    if (Array.isArray(initialState?.initialIndices) && initialState.initialIndices.length > 0) {
      return initialState.initialIndices;
    }
    if (Array.isArray(initialState?.allSamples) && initialState.allSamples.length > 0) {
      return initialState.allSamples.map((_, i) => i);
    }
    return [0];
  }, [initialState]);

  const [selectedSampleIndices, setSelectedSampleIndices] = useState(initialIndices);
  const lastSamplesRef = useRef(JSON.stringify(initialIndices));
  const inFlightKeyRef = useRef(null);
  const completedOverviewKeysRef = useRef(new Set());
  const hydratedInitialTsvRef = useRef(false);

  const [customCutoffs, setCustomCutoffs] = useState({
    benignMax: null,
    interMin: null,
    interMax: null,
    pathMin: null,
  });
  const [chr, setChr] = useState(initialState?.chr || "");
  const [start, setStart] = useState(initialState?.start || "");
  const [endPos, setEndPos] = useState(initialState?.endPos || "");
  const [filterTrigger, setFilterTrigger] = useState(0);
  const [methThreshold, setMethThreshold] = useState("");
  const [refGenome, setRefGenome] = useState("hg38");
  const pageSize = 500;
  const [expectedMotifOverrideColor, setExpectedMotifOverrideColor] = useState(null);

  // Extract metadata from initialState.tsvText once on mount (pages[0] is already initialized above)
  useEffect(() => {
    if (hydratedInitialTsvRef.current || !initialState?.tsvText) return;
    hydratedInitialTsvRef.current = true;

    extractMetadataAndClean(
      initialState.tsvText,
      setMethThreshold,
      setAvailableSamples,
      setRefGenome
    );
  }, [initialState]);

  // PAGINATION STATE
  const [currentPage, setCurrentPage] = useState(1);
  const SAMPLES_PER_PAGE = 10;

  const paginatedIndices = useMemo(() => {
    const offset = (currentPage - 1) * SAMPLES_PER_PAGE;
    return selectedSampleIndices.slice(offset, offset + SAMPLES_PER_PAGE);
  }, [selectedSampleIndices, currentPage]);

  const totalPages = Math.ceil(selectedSampleIndices.length / SAMPLES_PER_PAGE);
  const [hoverX, setHoverX] = useState(null);

  useEffect(() => {
    if (currentPage > totalPages && totalPages > 0) {
      setCurrentPage(1);
    }
  }, [selectedSampleIndices.length, totalPages, currentPage]);

  const lastLocusKeyRef = useRef(null);
  const currentRow = pages[currentPageIndex]?.[selectedIdx] || null;

  const defaultCutoffs = useMemo(() => {
    if (!currentRow || !currentRow.Chrom) {
      return { benignMax: null, interMin: null, interMax: null, pathMin: null };
    }

    const formattedChrom = currentRow.Chrom.startsWith("chr")
      ? currentRow.Chrom
      : `chr${currentRow.Chrom}`;

    const startNum = Number(currentRow.Start);
    const endNum = Number(currentRow.End);

    const coordKeys = [
      `${formattedChrom}:${startNum}-${endNum}`,
      `${formattedChrom}:${startNum - 1}-${endNum}`,
      `${formattedChrom}:${startNum - 1}-${endNum - 1}`
    ];

    const rawGene = currentRow.Gene_id || currentRow.Gene || currentRow.GENE || currentRow.gene || currentRow.ID;
    const geneKey = rawGene ? String(rawGene).toUpperCase().trim() : null;

    let match = null;
    for (const key of coordKeys) {
      if (strchiveCutoffs[key]) {
        match = strchiveCutoffs[key];
        break;
      }
    }

    if (!match && geneKey && strchiveCutoffs[geneKey]) {
      match = strchiveCutoffs[geneKey];
    }

    if (match) {
      return {
        benignMax: match.benignMax ?? match.benign_max ?? null,
        interMin:  match.interMin  ?? match.intermediate_min ?? null,
        interMax:  match.interMax  ?? match.intermediate_max ?? null,
        pathMin:   match.pathMin   ?? match.pathogenic_min ?? null,
      };
    }

    const parseVal = (val) => {
      if (val === undefined || val === null || val === "NA" || val === "" || val === "N/A") return null;
      const num = Number(val);
      return isNaN(num) ? null : num;
    };

    return {
      benignMax: parseVal(currentRow.benign_max ?? currentRow.BenignMax),
      interMin:  parseVal(currentRow.intermediate_min ?? currentRow.InterMin),
      interMax:  parseVal(currentRow.intermediate_max ?? currentRow.InterMax),
      pathMin:   parseVal(currentRow.pathogenic_min ?? currentRow.PathMin),
    };
  }, [currentRow]);

  useEffect(() => {
    if (currentRow?.Chrom && currentRow?.Start && currentRow?.End) {
      const locusKey = `${currentRow.Chrom}_${currentRow.Start}_${currentRow.End}`;
      if (lastLocusKeyRef.current && lastLocusKeyRef.current !== locusKey) {
        setExpectedMotifOverrideColor(null);
      }
      lastLocusKeyRef.current = locusKey;
    }
  }, [currentPageIndex, selectedIdx, currentRow]);

  const paginatedStr = useMemo(() => JSON.stringify(paginatedIndices), [paginatedIndices]);
  const selectedSamplesStr = useMemo(() => JSON.stringify(selectedSampleIndices), [selectedSampleIndices]);
  const pagesRef = useRef(pages);
  pagesRef.current = pages;

  const fetchPageTSV = useCallback(async (cursor, signal, targetPageIndex, targetSelectedIdx) => {
    const activeRow = pagesRef.current[targetPageIndex]?.[targetSelectedIdx];
    const targetChr = activeRow?.Chrom || chr;
    const targetStart = activeRow?.Start ?? start;
    const targetEnd = activeRow?.End ?? endPos;

    // OVERVIEW ENDPOINT ROUTING (only when we already have the locus row coordinates)
    if (viewMode === "overview" && activeRow && targetChr && targetStart !== "" && targetEnd !== "") {
      const formData = new FormData();

      if (vcfFile?.isLocal) {
        formData.append("vcf_path", vcfFile.name);
        formData.append("tbi_path", tbiFile.name);
      } else if (initialState?.sessionId) {
        formData.append("session_id", initialState.sessionId);
      } else {
        if (vcfFile) formData.append("vcf", vcfFile);
        if (tbiFile) formData.append("tbi", tbiFile);
      }

      formData.append("chr", targetChr);
      formData.append("start", targetStart);
      formData.append("end", targetEnd);

      if (customCutoffs.benignMax !== null) formData.append("benign_max", customCutoffs.benignMax);
      if (customCutoffs.interMin !== null) formData.append("inter_min", customCutoffs.interMin);
      if (customCutoffs.interMax !== null) formData.append("inter_max", customCutoffs.interMax);
      if (customCutoffs.pathMin !== null) formData.append("path_min", customCutoffs.pathMin);

      const res = await fetch("/api/vcf-overview-summary", {
        method: "POST",
        body: formData,
        signal
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.detail || "Failed to fetch overview summary");
      }

      const overviewJson = await res.json();
      return { overviewJson, nextCursor: null };
    }

    // DECOMPOSITION / METHYLATION / NEW PAGE CURSOR ENDPOINT
    const formData = new FormData();
    if (vcfFile?.isLocal) {
        formData.append("vcf_path", vcfFile.name);
        formData.append("tbi_path", tbiFile.name);
      } else if (initialState?.sessionId) {
        formData.append("session_id", initialState.sessionId);
      } else {
        if (vcfFile) formData.append("vcf", vcfFile);
        if (tbiFile) formData.append("tbi", tbiFile);
      }
    formData.append("page_size", pageSize);

    if (customCutoffs.benignMax !== null) formData.append("benign_max", customCutoffs.benignMax);
    if (customCutoffs.interMin !== null) formData.append("inter_min", customCutoffs.interMin);
    if (customCutoffs.interMax !== null) formData.append("inter_max", customCutoffs.interMax);
    if (customCutoffs.pathMin !== null) formData.append("path_min", customCutoffs.pathMin);

    const targetIndices = paginatedIndices;
    if (targetIndices && targetIndices.length > 0) {
      formData.append("samples", targetIndices.join(","));
    }
    if (cursor) {
      formData.append("last_cursor", cursor);
    } else {
      if (chr) formData.append("chr", chr);
      if (start) formData.append("start", start);
      if (endPos) formData.append("end", endPos);
    }

    const res = await fetch("/api/vcf-to-tsv-cursor", { method: "POST", body: formData, signal });
    if (!res.ok) {
      const errData = await res.json();
      throw new Error(errData.detail || "Failed to fetch data");
    }

    const text = await res.text();
    const nextCursor = res.headers.get("X-Next-Cursor");
    return { text, nextCursor };
  }, [vcfFile, tbiFile, chr, start, endPos, pageSize, viewMode, customCutoffs, paginatedIndices]);

  // THE DATA EFFECT (The "Engine")
  useEffect(() => {
    if (!vcfFile || !tbiFile) return;

    if (initialState?.tsvText && !hydratedInitialTsvRef.current && pages.length === 0) {
      return;
    }

    const currentSamplesStr = JSON.stringify(selectedSampleIndices);
    const isSampleChange = currentSamplesStr !== lastSamplesRef.current;
    const isInitialLoad = pages.length === 0 && !initialState?.tsvText;
    const isPageMissing = !pages[currentPageIndex];
    const isFilterReset = filterTrigger > 0;

    const activeRow = pages[currentPageIndex]?.[selectedIdx];
    const isOverviewMissing = viewMode === "overview" && Boolean(activeRow) && !activeRow.overviewLoaded;

    const isDataMissingForCurrentSamples =
      viewMode !== "overview" &&
      Boolean(activeRow) &&
      paginatedIndices.some(idx => {
        const name = availableSamples[idx];
        const sampleObj = activeRow?.samples?.[name];
        return !sampleObj || !Array.isArray(sampleObj.parsedDecomp);
      });

    const shouldFetch =
      isInitialLoad ||
      isFilterReset ||
      isSampleChange ||
      isPageMissing ||
      isOverviewMissing ||
      isDataMissingForCurrentSamples;

    if (!shouldFetch) return;

    const requestKey = `${viewMode}|${currentPageIndex}|${selectedIdx}|${activeRow?.Chrom || chr}:${activeRow?.Start ?? start}-${activeRow?.End ?? endPos}|${viewMode === "overview" ? "all" : paginatedStr}|${filterTrigger}`;
    if (inFlightKeyRef.current === requestKey) return;
    if (viewMode === "overview" && completedOverviewKeysRef.current.has(requestKey)) return;

    const controller = new AbortController();
    inFlightKeyRef.current = requestKey;
    lastSamplesRef.current = currentSamplesStr;

    let isMounted = true;
    const activeFilterReset = filterTrigger > 0;
    if (activeFilterReset) {
      setPages([]);
      setCursorHistory([null]);
      setFilterTrigger(0);
    }

    (async () => {
      setLoading(true);
      try {
        const currentCursor = activeFilterReset ? null : cursorHistory[currentPageIndex];
        if (currentPageIndex > 0 && currentCursor === undefined) {
          setLoading(false);
          return;
        }

        const { text, overviewJson, nextCursor } = await fetchPageTSV(
          currentCursor,
          controller.signal,
          currentPageIndex,
          selectedIdx
        );
        if (!isMounted) return;

        // OVERVIEW TAB JSON HANDLING
        if (overviewJson) {
          completedOverviewKeysRef.current.add(requestKey);
          setPages(prevPages => {
            const newPages = [...prevPages];
            if (!newPages[currentPageIndex]) newPages[currentPageIndex] = [];

            const existingRow = newPages[currentPageIndex][selectedIdx] || {};
            const mergedSamples = { ...(existingRow.samples || {}) };

            Object.entries(overviewJson.samples || {}).forEach(([sKey, sVal]) => {
              mergedSamples[sKey] = {
                ...(mergedSamples[sKey] || {}),
                ...sVal
              };
            });

            newPages[currentPageIndex][selectedIdx] = {
              ...existingRow,
              ...overviewJson,
              // Preserve original row coordinates so navigation never loses locus identity
              Chrom: existingRow.Chrom || overviewJson.Chrom,
              Start: existingRow.Start ?? overviewJson.Start,
              End: existingRow.End ?? overviewJson.End,
              samples: mergedSamples,
              overviewLoaded: true
            };
            return newPages;
          });
          setLoading(false);
          return;
        }

        // HANDLE TSV PARSING
        const cleanText = extractMetadataAndClean(text, setMethThreshold, setAvailableSamples, setRefGenome);
        const parsed = parseTSV(cleanText);

        if (parsed.length === 0) {
          setPages(prev => {
            const newPages = [...prev];
            newPages[currentPageIndex] = [];
            return newPages;
          });

          setCursorHistory(prev => {
            const next = [...prev];
            next[currentPageIndex + 1] = nextCursor;
            return next;
          });

          setLoading(false);
          return;
        }

        setAvailableSamples(prev => {
          const newNames = [];
          parsed.forEach(locus => {
            if (locus.samples) {
              Object.values(locus.samples).forEach(s => {
                if (s.SampleID && s.SampleID !== "NA") newNames.push(s.SampleID);
              });
            }
          });
          return Array.from(new Set([...prev, ...newNames]));
        });

        setPages(prevPages => {
          const newPages = activeFilterReset && currentPageIndex === 0 ? [] : [...prevPages];
          if (!newPages[currentPageIndex]) newPages[currentPageIndex] = [];

          const pageMap = new Map();
          newPages[currentPageIndex].forEach((r, i) => {
            if (r) pageMap.set(`${r.Chrom}_${r.Start}_${r.End}`, i);
          });

          parsed.forEach(newRow => {
            if (!newRow || newRow.Chrom === "Chrom") return;

            const locusKey = `${newRow.Chrom}_${newRow.Start}_${newRow.End}`;

            if (pageMap.has(locusKey)) {
              const existingIdx = pageMap.get(locusKey);
              newPages[currentPageIndex][existingIdx] = {
                ...newPages[currentPageIndex][existingIdx],
                samples: {
                  ...newPages[currentPageIndex][existingIdx].samples,
                  ...newRow.samples
                }
              };
            } else {
              newPages[currentPageIndex].push(newRow);
              pageMap.set(locusKey, newPages[currentPageIndex].length - 1);
            }
          });
          return newPages;
        });

        setCursorHistory(prev => {
          const next = [...prev];
          next[currentPageIndex + 1] = nextCursor;
          return next;
        });
      } catch (err) {
        if (err.name !== "AbortError" && isMounted) {
          setError(err.message);
        }
      } finally {
        if (inFlightKeyRef.current === requestKey) {
          inFlightKeyRef.current = null;
        }
        if (isMounted) setLoading(false);
      }
    })();

    return () => {
      isMounted = false;
      inFlightKeyRef.current = null;
      controller.abort();
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    filterTrigger, selectedSampleIndices, paginatedStr, vcfFile, tbiFile,
    currentPageIndex, selectedIdx, chr, start, endPos, pages.length,
    viewMode
  ]);

  const goNext = () => {
    const currentRows = pages[currentPageIndex] || [];

    if (selectedIdx < currentRows.length - 1) {
      setSelectedIdx(prev => prev + 1);
      return;
    }

    const nextCursor = cursorHistory[currentPageIndex + 1];

    if (nextCursor) {
      setCurrentPageIndex(prev => prev + 1);
      setSelectedIdx(0);
    }
  };

  const goPrev = () => {
    if (selectedIdx > 0) {
      setSelectedIdx(i => i - 1);
    } else if (currentPageIndex > 0) {
      const prevPageIndex = currentPageIndex - 1;
      const prevPageData = pages[prevPageIndex] || [];
      setCurrentPageIndex(prevPageIndex);
      setSelectedIdx(prevPageData.length > 0 ? prevPageData.length - 1 : 0);
    }
  };

  const hasNext =
    selectedIdx < (pages[currentPageIndex]?.length || 0) - 1 ||
    Boolean(cursorHistory[currentPageIndex + 1]);

  return {
    loading, error, pages, currentPageIndex, selectedIdx, setCurrentPageIndex, hasNext,
    chr, setChr, start, setStart, endPos, setEndPos, availableChroms,
    setSelectedIdx,
    applyRegionFilter: () => {
      setError(null);
      completedOverviewKeysRef.current.clear();
      setPages([]);
      setCursorHistory([null]);
      setCurrentPageIndex(0);
      setSelectedIdx(0);
      setFilterTrigger(p => p + 1);
    },
    goNext, goPrev, methThreshold,
    refGenome,
    availableSamples, selectedSampleIndices, setSelectedSampleIndices,
    paginatedIndices, currentPage, setCurrentPage, totalPages,
    hoverX, setHoverX,
    isMetadataExpanded, toggleMetadataExpansion: () => setIsMetadataExpanded(prev => !prev),
    expectedMotifOverrideColor, setExpectedMotifOverrideColor,
    defaultCutoffs,
    customCutoffs,
    updateCutoffs: (newCutoffs) => {
      setCustomCutoffs((prev) => {
        const isSame =
          prev.benignMax === newCutoffs.benignMax &&
          prev.interMin === newCutoffs.interMin &&
          prev.interMax === newCutoffs.interMax &&
          prev.pathMin === newCutoffs.pathMin;

        if (isSame) return prev;

        completedOverviewKeysRef.current.clear();
        setFilterTrigger((p) => p + 1);
        return newCutoffs;
      });
    },

    resetCutoffs: () => {
      setCustomCutoffs((prev) => {
        if (
          prev.benignMax === null &&
          prev.interMin === null &&
          prev.interMax === null &&
          prev.pathMin === null
        ) {
          return prev;
        }

        completedOverviewKeysRef.current.clear();
        setFilterTrigger((p) => p + 1);
        return { benignMax: null, interMin: null, interMax: null, pathMin: null };
      });
    }
  };
}