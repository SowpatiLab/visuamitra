import { getCanonicalMotif } from "./colorUtils";

// Helper for client-side pathogenicity evaluation
export function evaluateAllelePathogenicity(alleleMotif, repeatCount, defaultCutoffs = {}, customRules = {}) {
  if (!alleleMotif || alleleMotif === "NA") return 0; // Benign

  const normMotif = String(alleleMotif).trim().toUpperCase();
  const canonicalMotif = getCanonicalMotif(normMotif);

  // 1. Check Custom Motif Overrides
  const activeCustomRule = customRules[normMotif] || customRules[canonicalMotif];
  if (activeCustomRule) {
    const { benignMax, interMin, interMax, pathMin } = activeCustomRule;
    if (pathMin !== null && pathMin !== undefined && repeatCount >= pathMin) return 2; // Pathogenic
    if (interMin !== null && interMax !== null && repeatCount >= interMin && repeatCount <= interMax) return 1; // Intermediate
    if (benignMax !== null && repeatCount <= benignMax) return 0; // Benign
    return 0;
  }

  // 2. Check Standard Pathogenic Motifs
  const defaultPathoMotifs = (defaultCutoffs.pathogenicMotifs || [defaultCutoffs.Motif])
    .filter(Boolean)
    .map(m => String(m).trim().toUpperCase());

  const isPathoMatch = defaultPathoMotifs.includes(normMotif) || defaultPathoMotifs.includes(canonicalMotif);

  if (isPathoMatch) {
    const pathMin = defaultCutoffs.pathMin;
    const interMin = defaultCutoffs.interMin;
    const interMax = defaultCutoffs.interMax;
    const benignMax = defaultCutoffs.benignMax;

    if (pathMin !== null && pathMin !== undefined && repeatCount >= pathMin) return 2; // Pathogenic
    if (interMin !== null && interMax !== null && repeatCount >= interMin && repeatCount <= interMax) return 1; // Intermediate
    if (benignMax !== null && repeatCount <= benignMax) return 0; // Benign
    return 0;
  }

  // 3. Off-target / non-pathogenic motif expansion defaults to Benign (0)
  return 0;
}

export function parseTSV(text) {
  if (!text) return [];

  const allLines = text.split(/\r?\n/).filter(line => line.trim());
  const cleanLines = allLines.filter(line => !line.startsWith("##"));

  if (cleanLines.length < 2) return [];

  const header = cleanLines[0].split("\t").map(h => h.trim());
  const body = cleanLines.slice(1);
  const groupedData = new Map();

  body.forEach((line) => {
    const fields = line.split("\t");
    const obj = {};
    header.forEach((h, i) => { obj[h] = (fields[i] || "").trim(); });

    if (obj.Chrom === "Chrom" || obj.Start === "Start" || !obj.SampleIdx) return;

    const sIdx = parseInt(obj.SampleIdx);
    if (isNaN(sIdx)) return;

    const chrom = obj.Chrom || obj.CHROM || "NA";
    const start = obj.Start || obj.START || "NA";
    const end = obj.End || obj.END || "NA";
    const locusKey = `${chrom}_${start}_${end}`;

    const safeParse = (str) => {
      if (!str || str === "NA") return [];
      try {
        const jsonReady = str
          .replace(/'/g, '"')
          .replace(/\bNone\b/g, 'null');

        return JSON.parse(jsonReady);
      } catch (err) {
        console.warn("Parse error for string:", str, err);
        return [];
      }
    };

    const sequences = safeParse(obj.Sequences);
    const meanMeth = safeParse(obj.Mean_meth);
    const rawDecomp = safeParse(obj.Decomp_info);

    // Extract and parse AllelePathogenicity 
    const rawAllelePathStr = obj.AllelePathogenicity || fields[19] || "[]";
    let parsedAllelePath = safeParse(rawAllelePathStr);

    // Fallback parser if safeParse returned an empty array for string input like "0,1"
    if ((!parsedAllelePath || parsedAllelePath.length === 0) && rawAllelePathStr && rawAllelePathStr !== "[]") {
      parsedAllelePath = rawAllelePathStr
        .replace(/[\[\]']/g, "")
        .split(",")
        .map(s => s.trim())
        .filter(Boolean);
    }

    const transformTrack = (arr, rMotif) => {
      if (!Array.isArray(arr) || !Array.isArray(arr[0]) || !Array.isArray(arr[1])) {
        return { motifs: [], lengths: [], copies: [] };
      }

      const rawMotifs = arr[0];
      const rawLengths = arr[1];
      const safeRefMotif = String(rMotif || "").toUpperCase();

      const finalMotifs = [];
      const finalLengths = [];
      const finalCopies = [];

      for (let i = 0; i < rawMotifs.length; i++) {
        const m = rawMotifs[i];
        const len = rawLengths[i];
        const rawUpper = String(m || "").toUpperCase().trim();
        const mLen = rawUpper.length || 1;
        const calculatedCopies = len / mLen;

        const isNonRepetitive = calculatedCopies <= 1 || rawUpper.includes("N_REPETITIVE") || rawUpper.includes("FLANK");
        const activeMotifKey = isNonRepetitive ? rawUpper : getCanonicalMotif(m, safeRefMotif);
        const copies = isNonRepetitive ? calculatedCopies : len / (activeMotifKey.length || 1);

        if (finalMotifs.length > 0 && finalMotifs[finalMotifs.length - 1] === activeMotifKey) {
          finalLengths[finalLengths.length - 1] += len;
          finalCopies[finalCopies.length - 1] += copies;
        } else {
          finalMotifs.push(activeMotifKey);
          finalLengths.push(len);
          finalCopies.push(copies);
        }
      }

      return { motifs: finalMotifs, lengths: finalLengths, copies: finalCopies };
    };

    let parsedDecomp = Array.isArray(rawDecomp)
      ? rawDecomp.map(track => transformTrack(track, obj.Motif))
      : [];

    const sampleAlleleTracks = parsedDecomp.slice(1);
    const isDiploidOrMore = obj.GT && (obj.GT.includes("|") || obj.GT.includes("/"));

    // Align AllelePathogenicity array length when tracks are duplicated 
    if (sampleAlleleTracks.length === 1 && isDiploidOrMore) {
      sampleAlleleTracks.push(JSON.parse(JSON.stringify(sampleAlleleTracks[0])));
      if (parsedAllelePath.length === 1) {
        parsedAllelePath.push(parsedAllelePath[0]);
      }
    }

    if (sampleAlleleTracks.length === 0) {
      sampleAlleleTracks.push({ motifs: [], lengths: [], copies: [] });
    }

    const trackLengths = (Array.isArray(sequences) ? sequences : []).map(seq => seq?.length || 0);

    while (trackLengths.length < sampleAlleleTracks.length) {
      trackLengths.push(0);
    }
    if (trackLengths.length > sampleAlleleTracks.length) {
      trackLengths.length = sampleAlleleTracks.length;
    }

    const aLen1 = Number(obj.Allele_Len1) || 0;
    const aLen2 = Number(obj.Allele_Len2) || 0;

    const rawLpmStr = obj.LPM || "NA";
    const lpmArray = rawLpmStr !== "NA" ? rawLpmStr.split(/[:|,/]/) : ["NA", "NA"];
    const maxSampleTrackLen = trackLengths.length > 0 ? Math.max(...trackLengths) : 0;

    const pathogenicityVal = obj.Pathogenicity ? obj.Pathogenicity.trim() : "NA";
    const rawInheritance = obj.Inheritance || fields[18] || "NA";
    const inheritanceVal = rawInheritance ? rawInheritance.trim() : "NA";

    // Evaluate sample allele tracks with client-side overrides
    const evaluatedAlleleStates = sampleAlleleTracks.map(track => {
      const primaryMotif = track.motifs[0] || obj.Motif;
      const copyCount = track.copies.reduce((acc, c) => acc + c, 0);
      return evaluateAllelePathogenicity(
        primaryMotif, 
        copyCount, 
        {
          pathMin: Number(obj.pathogenic_min) || null,
          interMin: Number(obj.intermediate_min) || null,
          interMax: Number(obj.intermediate_max) || null,
          benignMax: Number(obj.benign_max) || null,
          Motif: obj.Motif
        }
      );
    });

    // Attach AllelePathogenicity to sampleData 
    const sampleData = {
      ...obj,
      alleleLen1: aLen1,
      alleleLen2: aLen2,
      lpm: lpmArray,
      trackLengths: trackLengths,
      sequences: sequences,
      meanMeth: meanMeth,
      SampleIdx: sIdx,
      parsedDecomp: sampleAlleleTracks,
      Pathogenicity: pathogenicityVal,
      Inheritance: inheritanceVal,
      AllelePathogenicity: parsedAllelePath.length > 0 ? parsedAllelePath :evaluatedAlleleStates
    };

    if (!groupedData.has(locusKey)) {
      const actualRefTrack = (Array.isArray(rawDecomp) && rawDecomp.length > 0)
        ? transformTrack(rawDecomp[0], obj.Motif)
        : { motifs: [], lengths: [], copies: [] };

      groupedData.set(locusKey, {
        Chrom: chrom, Start: start, End: end,
        ID: obj.ID || "NA",
        Motif: obj.Motif || "NA",
        Pathogenicity: pathogenicityVal,
        Inheritance: inheritanceVal,
        AllelePathogenicity: parsedAllelePath,
        benign_min: obj.benign_min || obj.Benign_Min || "NA",
        benign_max: obj.benign_max || obj.Benign_Max || "NA",
        intermediate_min: obj.intermediate_min || obj.Inter_Min || obj.inter_min || "NA",
        intermediate_max: obj.intermediate_max || obj.Inter_Max || obj.inter_max || "NA",
        pathogenic_min: obj.pathogenic_min || obj.Path_Min || obj.path_min || "NA",
        pathogenic_max: obj.pathogenic_max || obj.Path_Max || obj.path_max || "NA",
        samples: {},
        refTrack: actualRefTrack,
        maxAlleleLen: maxSampleTrackLen
      });
    }

    const locus = groupedData.get(locusKey);
    locus.samples[sIdx] = sampleData;

    const sName = obj.SampleID;
    if (sName && sName !== "NA") {
      locus.samples[sName] = sampleData;
    }

    locus.maxAlleleLen = Math.max(locus.maxAlleleLen, maxSampleTrackLen);
  });

  //console.log("Parsed Locus Data:", Array.from(groupedData.values()));
  return Array.from(groupedData.values());
}