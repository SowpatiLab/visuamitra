// ./utils/parseMetadataFile.js

const FALLBACK_SAMPLE_ID_HEADERS = [
  "sampleid",
  "sample_id",
  "sample",
  "id",
  "individual",
  "nhgri_id",
  "nhgriid",
  "subject",
  "donor"
];

function buildKnownSampleIdSets(availableSamples = [], rowSamples = {}) {
  const knownExactIds = new Set();
  const knownPrefixIds = new Set();

  const addKnownId = (val) => {
    if (!val) return;
    const clean = String(val).trim().toLowerCase();
    knownExactIds.add(clean);
    knownPrefixIds.add(clean.split("-")[0].trim());
  };

  availableSamples.forEach(addKnownId);
  if (rowSamples) {
    Object.entries(rowSamples).forEach(([k, s]) => {
      addKnownId(k);
      if (s?.SampleID) addKnownId(s.SampleID);
    });
  }

  return { knownExactIds, knownPrefixIds };
}

function detectSampleIdColumn(headers, parsedRows, knownExactIds, knownPrefixIds) {
  let sampleIdIdx = -1;
  let bestMatchCount = 0;

  // 1. Primary: match column values against loaded samples
  if (knownPrefixIds.size > 0) {
    headers.forEach((h, colIdx) => {
      if (!h) return;
      const matched = new Set();
      for (const fields of parsedRows) {
        const rawVal = (fields[colIdx] || "").trim().toLowerCase();
        if (!rawVal) continue;
        const prefix = rawVal.split("-")[0].trim();
        if (knownExactIds.has(rawVal) || knownPrefixIds.has(prefix)) {
          matched.add(prefix);
        }
      }
      // Strict ">" keeps the leftmost column on ties
      if (matched.size > bestMatchCount) {
        bestMatchCount = matched.size;
        sampleIdIdx = colIdx;
      }
    });
  }

  // 2. Fallback: header name heuristic
  if (sampleIdIdx === -1) {
    sampleIdIdx = headers.findIndex((h) =>
      FALLBACK_SAMPLE_ID_HEADERS.includes(h.toLowerCase())
    );
  }

  return sampleIdIdx;
}

export function parseSampleMetadataText(text, fileName = "", availableSamples = [], rowSamples = {}) {
  const delimiter = fileName.endsWith(".tsv") || text.includes("\t") ? "\t" : ",";
  const lines = text.split(/\r?\n/).filter((l) => l.trim() && !l.startsWith("#"));

  if (lines.length < 2) {
    throw new Error("Uploaded file is empty or missing data rows.");
  }

  const rawHeaders = lines[0].split(delimiter).map((h) => h.trim().replace(/^"|"$/g, ""));
  // Stop at the first empty header so trailing side-tables are ignored
  const firstEmptyIdx = rawHeaders.findIndex((h) => h === "");
  const headers = firstEmptyIdx === -1 ? rawHeaders : rawHeaders.slice(0, firstEmptyIdx);

  const parsedRows = lines
    .slice(1)
    .map((line) => line.split(delimiter).map((f) => f.trim().replace(/^"|"$/g, "")));

  const { knownExactIds, knownPrefixIds } = buildKnownSampleIdSets(availableSamples, rowSamples);
  const sampleIdIdx = detectSampleIdColumn(headers, parsedRows, knownExactIds, knownPrefixIds);

  if (sampleIdIdx === -1) {
    throw new Error(
      "Could not detect a Sample ID column matching any loaded samples. Please ensure one column contains sample IDs matching the VCF."
    );
  }

  // Keep all other non-empty columns as-is (deduplicated case-insensitively)
  const seenHeaders = new Set();
  const categoryCols = [];
  headers.forEach((h, idx) => {
    if (idx === sampleIdIdx || !h) return;
    const lower = h.toLowerCase();
    if (seenHeaders.has(lower)) return;
    seenHeaders.add(lower);
    categoryCols.push({ header: h, idx });
  });

  const availableCategories = categoryCols.map((c) => c.header);
  const metadataMap = {};

  for (const fields of parsedRows) {
    const sId = fields[sampleIdIdx];
    if (!sId) continue;

    const attrs = {};
    categoryCols.forEach(({ header, idx }) => {
      attrs[header] = fields[idx] || "Unassigned";
    });

    metadataMap[sId] = attrs;
    metadataMap[sId.split("-")[0]] = attrs;
  }

  return {
    metadataMap,
    availableCategories,
    selectedCategory: availableCategories.length > 0 ? availableCategories[0] : "AlleleType",
    fileName
  };
}