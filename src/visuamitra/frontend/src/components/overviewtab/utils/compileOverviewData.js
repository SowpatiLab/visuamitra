// ./utils/compileOverviewData.js
import {
  applyJitter,
  parseMethylationValues,
  extractMotifName,
  extractPositiveNumber,
  parseLpmValue,
  extractLpmFromDecompTrack
} from "./overviewDataHelpers";

const DEFAULT_ALLELE1_COLOR = "#2478d1";
const DEFAULT_ALLELE2_COLOR = "#eb1c3f";

function findSampleRecord(rowSamples, fullSampleName, samplePrefix, sampleIdent, availableSamples) {
  const availableIdx = fullSampleName ? availableSamples.indexOf(fullSampleName) : -1;

  return (
    rowSamples[fullSampleName] ||
    rowSamples[samplePrefix] ||
    rowSamples[sampleIdent] ||
    rowSamples[String(sampleIdent)] ||
    (availableIdx !== -1 ? rowSamples[availableIdx] || rowSamples[String(availableIdx)] : null) ||
    Object.values(rowSamples).find(
      (s) =>
        s &&
        (String(s.SampleID) === String(fullSampleName) ||
          String(s.SampleID || "").split("-")[0].trim() === samplePrefix ||
          (fullSampleName && s.SampleID && fullSampleName.startsWith(s.SampleID.split("-")[0])))
    )
  );
}

function parseSampleLpm(sample, fallbackMotif) {
  let a1 = extractPositiveNumber(
    sample.lpm1 ?? sample.LPM1 ?? sample.allele1_lpm ?? sample.allele1_LPM ?? sample.a1_lpm
  );
  let a2 = extractPositiveNumber(
    sample.lpm2 ?? sample.LPM2 ?? sample.allele2_lpm ?? sample.allele2_LPM ?? sample.a2_lpm
  );
  let motif = fallbackMotif;

  if (a1 !== null || a2 !== null) {
    return { a1LpmCount: a1, a2LpmCount: a2 ?? a1, motif };
  }

  const rawLpm =
    sample.lpm ??
    sample.LPM ??
    sample.LPM_counts ??
    sample.lpm_counts ??
    sample.LPM_count ??
    sample.lpm_count ??
    sample.LPM_copies ??
    sample.lpm_copies ??
    sample.motif_lpm ??
    sample.LPM_str;

  if (rawLpm !== undefined && rawLpm !== null) {
    [a1, a2] = parseLpmValue(rawLpm);
    if (motif === "NA" || !motif) {
      motif = extractMotifName(String(rawLpm)) || fallbackMotif || "NA";
    }
  }

  if (a1 === null && a2 === null && Array.isArray(sample.parsedDecomp)) {
    a1 = extractLpmFromDecompTrack(sample.parsedDecomp[0]);
    a2 = extractLpmFromDecompTrack(sample.parsedDecomp[1]) ?? a1;
  }

  return { a1LpmCount: a1, a2LpmCount: a2, motif };
}

export function compileOverviewData({
  row,
  selectedSamples = [],
  availableSamples = [],
  metadataMap = {},
  selectedCategory = "AlleleType"
}) {
  if (!row || !row.samples || selectedSamples.length === 0) {
    return { scatterPoints: [], lpmScatterPoints: [], waterfallBars: [], discoveredMotif: "NA" };
  }

  const scatterPoints = [];
  const lpmScatterPoints = [];
  const waterfallBars = [];
  let discoveredMotif = row.Motif || "NA";

  selectedSamples.forEach((sampleIdent, idx) => {
    const fullSampleName = typeof sampleIdent === "number" ? availableSamples[sampleIdent] : sampleIdent;
    const samplePrefix = fullSampleName ? fullSampleName.split("-")[0].trim() : "";
    const displayName = samplePrefix || `Sample ${idx}`;

    const sample = findSampleRecord(row.samples, fullSampleName, samplePrefix, sampleIdent, availableSamples);
    if (!sample) return;

    const sampleMeta = metadataMap[fullSampleName] || metadataMap[samplePrefix] || metadataMap[sample?.SampleID] || {};

    const track1Len = sample.parsedDecomp?.[0]?.lengths?.reduce((a, b) => a + (Number(b) || 0), 0) || 0;
    const track2Len = sample.parsedDecomp?.[1]?.lengths?.reduce((a, b) => a + (Number(b) || 0), 0) || 0;

    const len1 = Number(sample.alleleLen1 || track1Len || 0);
    const len2 = Number(sample.alleleLen2 || track2Len || (sample.parsedDecomp?.length > 1 ? len1 : 0));
    const hasValidLen1 = !isNaN(len1) && len1 > 0;
    const hasValidLen2 = !isNaN(len2) && len2 > 0;

    // Methylation
    const rawMeth = sample.Mean_meth || sample.meanMeth;
    const hasMethData = rawMeth && rawMeth !== "NA" && rawMeth !== "." && rawMeth !== ".,." && rawMeth !== "";
    let m1 = NaN;
    let m2 = NaN;
    if (hasMethData) {
      const [rawM1, rawM2] = parseMethylationValues(rawMeth);
      m1 = rawM1 > 1.0 ? rawM1 / 100 : rawM1;
      m2 = rawM2 > 1.0 ? rawM2 / 100 : rawM2;
    }

    // LPM copy number
    const lpmResult = parseSampleLpm(sample, discoveredMotif);
    const { a1LpmCount, a2LpmCount } = lpmResult;
    discoveredMotif = lpmResult.motif;

   const getGroupVal = (alleleLabel) => {
      if (selectedCategory === "Haplotype") {
        const rawHap = String(sample.Haplotag || "").trim().toUpperCase();
        if (rawHap === "H1" || rawHap === "1" || rawHap === "HP1") return "H1";
        if (rawHap === "H2" || rawHap === "2" || rawHap === "HP2") return "H2";
        return "Unknown";
      }
      if (selectedCategory === "Strand") {
        const rawStrand = String(sample.Strand || "").trim();
        if (rawStrand === "+") return "+";
        if (rawStrand === "-" || rawStrand === "−") return "−";
        return "Unknown";
      }
      return selectedCategory === "AlleleType"
        ? alleleLabel
        : sampleMeta[selectedCategory] || "Unassigned";
    };
    // Waterfall bars (both slots preserved)
    waterfallBars.push({
      id: `${fullSampleName}-a1-wf`,
      sampleId: displayName,
      fullName: fullSampleName || displayName,
      alleleType: "Allele 1",
      rawAlleleLength: hasValidLen1 ? len1 : 0,
      isMissing: !hasValidLen1,
      rawMethylation: hasValidLen1 && !isNaN(m1) ? m1 : undefined,
      rawLpmCount: hasValidLen1 && a1LpmCount !== null ? a1LpmCount : undefined,
      groupVal: getGroupVal("Allele 1"),
      metadata: sampleMeta
    });

    waterfallBars.push({
      id: `${fullSampleName}-a2-wf`,
      sampleId: displayName,
      fullName: fullSampleName || displayName,
      alleleType: "Allele 2",
      rawAlleleLength: hasValidLen2 ? len2 : 0,
      isMissing: !hasValidLen2,
      rawMethylation: hasValidLen2 && !isNaN(m2) ? m2 : undefined,
      rawLpmCount: hasValidLen2 && a2LpmCount !== null ? a2LpmCount : undefined,
      groupVal: getGroupVal("Allele 2"),
      metadata: sampleMeta
    });

    if (!hasValidLen1 && !hasValidLen2) return;

    // Methylation scatter points
    if (hasMethData) {
      if (hasValidLen1 && !isNaN(m1)) {
        scatterPoints.push({
          id: `${fullSampleName}-a1-meth`,
          sampleId: displayName,
          fullName: fullSampleName || displayName,
          alleleLength: applyJitter(len1, 0.6),
          rawAlleleLength: len1,
          methylation: applyJitter(m1, 0.012),
          rawMethylation: m1,
          alleleType: "Allele 1",
          groupVal: getGroupVal("Allele 1"),
          metadata: sampleMeta,
          shape: "circle",
          defaultColor: DEFAULT_ALLELE1_COLOR
        });
      }
      if (hasValidLen2 && !isNaN(m2)) {
        scatterPoints.push({
          id: `${fullSampleName}-a2-meth`,
          sampleId: displayName,
          fullName: fullSampleName || displayName,
          alleleLength: applyJitter(len2, 0.6),
          rawAlleleLength: len2,
          methylation: applyJitter(m2, 0.012),
          rawMethylation: m2,
          alleleType: "Allele 2",
          groupVal: getGroupVal("Allele 2"),
          metadata: sampleMeta,
          shape: "diamond",
          defaultColor: DEFAULT_ALLELE2_COLOR
        });
      }
    }

    // LPM scatter points
    if (hasValidLen1 && a1LpmCount !== null) {
      lpmScatterPoints.push({
        id: `${fullSampleName}-a1-lpm`,
        sampleId: displayName,
        fullName: fullSampleName || displayName,
        alleleLength: applyJitter(len1, 0.6),
        rawAlleleLength: len1,
        lpmCount: applyJitter(a1LpmCount, 0.22),
        rawLpmCount: a1LpmCount,
        alleleType: "Allele 1",
        groupVal: getGroupVal("Allele 1"),
        metadata: sampleMeta,
        shape: "circle",
        defaultColor: DEFAULT_ALLELE1_COLOR
      });
    }
    if (hasValidLen2 && a2LpmCount !== null) {
      lpmScatterPoints.push({
        id: `${fullSampleName}-a2-lpm`,
        sampleId: displayName,
        fullName: fullSampleName || displayName,
        alleleLength: applyJitter(len2, 0.6),
        rawAlleleLength: len2,
        lpmCount: applyJitter(a2LpmCount, 0.22),
        rawLpmCount: a2LpmCount,
        alleleType: "Allele 2",
        groupVal: getGroupVal("Allele 2"),
        metadata: sampleMeta,
        shape: "diamond",
        defaultColor: DEFAULT_ALLELE2_COLOR
      });
    }
  });

  waterfallBars.sort((a, b) => {
    if (a.isMissing !== b.isMissing) return a.isMissing ? 1 : -1;
    if (b.rawAlleleLength !== a.rawAlleleLength) return b.rawAlleleLength - a.rawAlleleLength;
    return a.alleleType.localeCompare(b.alleleType);
  });

  return { scatterPoints, lpmScatterPoints, waterfallBars, discoveredMotif };
}