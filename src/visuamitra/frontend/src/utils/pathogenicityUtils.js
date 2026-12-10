import { getCanonicalMotif } from "./colorUtils";

function hasVal(v) {
  return v !== null && v !== undefined && v !== "" && !Number.isNaN(Number(v));
}

function classifyCopyCount(copyCount, { benignMax, interMin, interMax, pathMin }) {
  const bMax = hasVal(benignMax) ? Number(benignMax) : null;
  const iMin = hasVal(interMin) ? Number(interMin) : null;
  const iMax = hasVal(interMax) ? Number(interMax) : null;
  const pMin = hasVal(pathMin) ? Number(pathMin) : null;

  // Contraction locus when benign threshold > pathogenic threshold (e.g., benignMax = 2, pathMin = 1)
  const isContraction = bMax !== null && pMin !== null && bMax > pMin;

  if (isContraction) {
    if (pMin !== null && copyCount <= pMin) return 2; // Pathogenic (contracted)
    if (iMin !== null && iMax !== null) {
      const low = Math.min(iMin, iMax);
      const high = Math.max(iMin, iMax);
      if (copyCount >= low && copyCount <= high) return 1; // Intermediate
    }
    if (bMax !== null && copyCount >= bMax) return 0; // Benign (non-contracted)
    return 0;
  }

  // Standard expansion locus (benignMax <= pathMin)
  if (pMin !== null && copyCount >= pMin) return 2; // Pathogenic (expanded)
  if (iMin !== null && iMax !== null && copyCount >= iMin && copyCount <= iMax) return 1; // Intermediate
  if (bMax !== null && copyCount <= bMax) return 0; // Benign
  return 0;
}

export function evaluateAlleleState(alleleMotif, copyCount, defaultCutoffs = {}, customRules = {}) {
  if (!alleleMotif || alleleMotif === "NA") return 0; // Benign

  const refMotif = String(defaultCutoffs.Motif || "").trim().toUpperCase();
  const normMotif = String(alleleMotif).trim().toUpperCase();
  const canonicalAlleleMotif = getCanonicalMotif(normMotif, refMotif);

  // 1. FRONTEND BYPASS FOR CUSTOM MOTIF RULES
  let activeCustomRule = null;
  if (customRules && typeof customRules === "object") {
    for (const [ruleMotif, ruleBounds] of Object.entries(customRules)) {
      const normRuleMotif = String(ruleMotif).trim().toUpperCase();
      if (
        normRuleMotif === normMotif ||
        getCanonicalMotif(normRuleMotif) === canonicalAlleleMotif
      ) {
        activeCustomRule = ruleBounds;
        break;
      }
    }
  }

  if (activeCustomRule) {
    return classifyCopyCount(copyCount, activeCustomRule);
  }

  // 2. DEFAULT REFERENCE LOGIC (if no custom rule exists for this motif)
  const defaultPathoMotifs = (defaultCutoffs.pathogenicMotifs || [defaultCutoffs.Motif])
    .filter(Boolean)
    .map(m => String(m).trim().toUpperCase());

  const isPathoMatch = defaultPathoMotifs.some(m =>
    m === normMotif || getCanonicalMotif(m, refMotif) === canonicalAlleleMotif
  );

  if (isPathoMatch) {
    return classifyCopyCount(copyCount, {
      pathMin: defaultCutoffs.pathMin ?? defaultCutoffs.pathogenic_min,
      interMin: defaultCutoffs.interMin ?? defaultCutoffs.intermediate_min,
      interMax: defaultCutoffs.interMax ?? defaultCutoffs.intermediate_max,
      benignMax: defaultCutoffs.benignMax ?? defaultCutoffs.benign_max
    });
  }

  return 0;
}

export function reevaluateLocusSamples(locusRow, customCutoffs = {}, customMotifRules = {}, defaultCutoffs = {}) {
  if (!locusRow || !locusRow.samples) return locusRow;

  const cleanCustomCutoffs = Object.fromEntries(
    Object.entries(customCutoffs || {}).filter(
      ([, v]) => v !== null && v !== undefined && v !== ""
    )
  );

  const mergedDefaults = {
    ...locusRow,
    ...defaultCutoffs,
    ...cleanCustomCutoffs
  };

  const healthStateNames = { 0: "Benign", 1: "Intermediate", 2: "Pathogenic", 3: "Unknown" };
  const isDominant = String(locusRow.Inheritance || locusRow.Pathogenicity || "").toUpperCase().includes("DOMINANT") ||
                     String(locusRow.Inheritance || "").toUpperCase().includes("AD");

  const updatedSamples = {};

  Object.entries(locusRow.samples).forEach(([sKey, sampleData]) => {
    if (!sampleData || typeof sampleData !== "object" || !Array.isArray(sampleData.parsedDecomp)) {
      updatedSamples[sKey] = sampleData;
      return;
    }

    // Evaluate each allele track across ALL internal sub-motifs
    const newAlleleStates = sampleData.parsedDecomp.map((track) => {
      const motifsList = track.motifs || [];
      const copiesList = track.copies || [];

      let maxTrackSeverity = 0;

      if (motifsList.length > 0) {
        // Iterate through all motif blocks in this track (e.g. CAG, CAACA, CCG, ACC...)
        for (let i = 0; i < motifsList.length; i++) {
          const mName = motifsList[i];
          const mCopies = Number(copiesList[i] || 0);

          const blockState = evaluateAlleleState(mName, mCopies, mergedDefaults, customMotifRules);
          
          if (blockState > maxTrackSeverity) {
            maxTrackSeverity = blockState; // Take highest severity (2 > 1 > 0)
          }
        }
      } else {
        // Fallback if motifs list is empty
        const primaryMotif = locusRow.Motif;
        const totalCopies = copiesList.reduce((a, b) => a + Number(b || 0), 0);
        maxTrackSeverity = evaluateAlleleState(primaryMotif, totalCopies, mergedDefaults, customMotifRules);
      }

      return maxTrackSeverity;
    });

    // Derive overall Sample Pathogenicity State based on inheritance mode
    let newSampleHealth = "Benign";
    if (newAlleleStates.length > 0) {
      if (isDominant) {
        const maxState = Math.max(...newAlleleStates);
        newSampleHealth = healthStateNames[maxState] || "Benign";
      } else {
        // Recessive Mode
        const stateSet = new Set(newAlleleStates);
        if (stateSet.size === 1) {
          newSampleHealth = healthStateNames[newAlleleStates[0]] || "Benign";
        } else if (stateSet.has(0)) {
          newSampleHealth = "Benign";
        } else {
          const minState = Math.min(...newAlleleStates);
          newSampleHealth = healthStateNames[minState] || "Benign";
        }
      }
    }

    updatedSamples[sKey] = {
      ...sampleData,
      AllelePathogenicity: newAlleleStates,
      Pathogenicity: newSampleHealth
    };
  });

  return {
    ...locusRow,
    samples: updatedSamples
  };
}