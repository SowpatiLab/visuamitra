import { getCanonicalMotif } from "../../../utils/colorUtils";

const DECODE64_DICT = {
  A: 0.0, B: 1.56, C: 3.12, D: 4.69, E: 6.25, F: 7.81, G: 9.38, H: 10.94,
  I: 12.5, J: 14.06, K: 15.62, L: 17.19, M: 18.75, N: 20.31, O: 21.88, P: 23.44,
  Q: 25.0, R: 26.56, S: 28.12, T: 29.69, U: 31.25, V: 32.81, W: 34.38, X: 35.94,
  Y: 37.5, Z: 39.06, a: 40.62, b: 42.19, c: 43.75, d: 45.31, e: 46.88, f: 48.44,
  g: 50.0, h: 51.56, i: 53.12, j: 54.69, k: 56.25, l: 57.81, m: 59.38, n: 60.94,
  o: 62.5, p: 64.06, q: 65.62, r: 67.19, s: 68.75, t: 70.31, u: 71.88, v: 73.44,
  w: 75.0, x: 76.56, y: 78.12, z: 79.69, 0: 81.25, 1: 82.81, 2: 84.38, 3: 85.94,
  4: 87.5, 5: 89.06, 6: 90.62, 7: 92.19, 8: 93.75, 9: 95.31, "+": 96.88, "/": 100.0,
  "-": -1, "*": -2, ".": -2
};

function getCgPositions(seq) {
  if (!seq || seq === ".") return [];
  const positions = [];
  const upper = seq.toUpperCase();
  let i = 0;
  while (i < upper.length - 1) {
    if (upper[i] === "C" && upper[i + 1] === "G") {
      positions.push(i);
      i += 2;
    } else {
      i += 1;
    }
  }
  return positions;
}

function decodeMethylation(seq, mvStr, maStr) {
  if (!mvStr || mvStr === "." || mvStr === "NA" || !maStr || maStr === "." || maStr === "NA") {
    return { methTagStr: JSON.stringify([]), meanMethStr: JSON.stringify(["NA"]), hasAmbiguous: false };
  }

  const positions = getCgPositions(seq);
  const levels = [];
  let hasAmbiguous = false;

  for (let i = 0; i < mvStr.length; i++) {
    const val = DECODE64_DICT[mvStr[i]] ?? 0.0;
    if (val === -1) hasAmbiguous = true;
    levels.push(val);
  }

  // Match visuamitra_script.py: pad with 0.0 or truncate to CpG count
  while (levels.length < positions.length) levels.push(0.0);
  const alignedLevels = levels.length > positions.length ? levels.slice(0, positions.length) : levels;

  const meanVal = Number(maStr);
  return {
    methTagStr: JSON.stringify([[positions, alignedLevels]]),
    meanMethStr: JSON.stringify([Number.isFinite(meanVal) ? meanVal : "NA"]),
    hasAmbiguous
  };
}

function parseDSString(dseq, refMotif) {
  if (!dseq || dseq === "." || dseq === "NA") {
    return { motifs: [], lengths: [], copies: [] };
  }

  const safeRef = String(refMotif || "").toUpperCase();
  const tokens = dseq.split("-").filter(Boolean);
  const finalMotifs = [];
  const finalLengths = [];
  const finalCopies = [];

  for (const token of tokens) {
    let activeMotifKey;
    let len;
    let copies;

    const openIdx = token.indexOf("(");
    const closeIdx = token.indexOf(")");

    if (openIdx !== -1 && closeIdx > openIdx) {
      const rawMotif = token.slice(openIdx + 1, closeIdx).trim().toUpperCase();
      const count = parseInt(token.slice(closeIdx + 1), 10) || 1;
      activeMotifKey = getCanonicalMotif(rawMotif, safeRef);
      len = count * rawMotif.length;
      copies = count;
    } else {
      const rawUpper = token.trim().toUpperCase();
      activeMotifKey = rawUpper;
      len = rawUpper.length;
      copies = 1;
    }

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
}

// PASS 1: Fast chunked scan to build a lightweight byte-offset index per locus
export async function indexReadWiseTSV(file, chunkSize = 4 * 1024 * 1024) {
  const decoder = new TextDecoder("utf-8");
  const locusMap = new Map();

  let offset = 0;
  let leftoverBytes = new Uint8Array(0);
  let header = null;
  let colIdx = { chrom: 0, start: 1, end: 2, motif: 3 };

  const processLine = (lineStr, lineStartByte, lineEndByte) => {
    const trimmed = lineStr.trim();
    if (!trimmed) return;

    if (!header) {
      header = trimmed.replace(/^#/, "").split("\t").map((h) => h.trim().toUpperCase());
      colIdx = {
        chrom: header.indexOf("CHROM"),
        start: header.indexOf("START"),
        end: header.indexOf("END"),
        motif: header.indexOf("MOTIF")
      };
      return;
    }

    const parts = trimmed.split("\t");
    const chrom = parts[colIdx.chrom];
    const start = parts[colIdx.start];
    const end = parts[colIdx.end];
    if (!chrom || !start || !end) return;

    const motif = colIdx.motif >= 0 ? (parts[colIdx.motif] || "NA") : "NA";
    const key = `${chrom}_${start}_${end}`;

    if (!locusMap.has(key)) {
      locusMap.set(key, {
        Chrom: chrom,
        Start: start,
        End: end,
        ID: `${chrom}:${start}-${end}`,
        Motif: motif,
        readCount: 0,
        ranges: [[lineStartByte, lineEndByte]]
      });
    } else {
      const entry = locusMap.get(key);
      entry.readCount += 1;
      const last = entry.ranges[entry.ranges.length - 1];
      // Merge contiguous byte ranges so sorted TSVs stay a single slice per locus
      if (last[1] === lineStartByte) {
        last[1] = lineEndByte;
      } else {
        entry.ranges.push([lineStartByte, lineEndByte]);
      }
      return;
    }
    locusMap.get(key).readCount = 1;
  };

  while (offset < file.size) {
    const sliceEnd = Math.min(offset + chunkSize, file.size);
    const buffer = await file.slice(offset, sliceEnd).arrayBuffer();
    const chunk = new Uint8Array(buffer);

    // Combine leftover bytes from previous chunk with current chunk
    const combined = new Uint8Array(leftoverBytes.length + chunk.length);
    combined.set(leftoverBytes, 0);
    combined.set(chunk, leftoverBytes.length);

    const baseByte = offset - leftoverBytes.length;
    let lineStart = 0;

    for (let i = 0; i < combined.length; i++) {
      if (combined[i] === 10) { // '\n'
        const lineStr = decoder.decode(combined.subarray(lineStart, i));
        processLine(lineStr, baseByte + lineStart, baseByte + i + 1);
        lineStart = i + 1;
      }
    }

    leftoverBytes = combined.slice(lineStart);
    offset = sliceEnd;
  }

  // Handle final line without trailing newline
  if (leftoverBytes.length > 0) {
    const lineStartByte = file.size - leftoverBytes.length;
    processLine(decoder.decode(leftoverBytes), lineStartByte, file.size);
  }

  return { header: header || [], lociIndex: Array.from(locusMap.values()) };
}

// PASS 2: Read and decode ONLY the active locus from disk
export async function loadLocusFromFile(file, header, locusMeta, fileName = "") {
  const textChunks = await Promise.all(
    locusMeta.ranges.map(([startByte, endByte]) => file.slice(startByte, endByte).text())
  );
  const lines = textChunks.join("").split(/\r?\n/).filter((l) => l.trim());

  const samples = {};
  const readOrder = [];
  let maxAlleleLen = 0;

  lines.forEach((line, rowIdx) => {
    const fields = line.split("\t");
    const rec = {};
    header.forEach((h, i) => {
      rec[h] = (fields[i] || "").trim();
    });

    const readId = rec.READ_ID || `read_${rowIdx + 1}`;
    const haplotag = rec.HAPLOTAG || "";
    const strand = rec.STRAND || "";
    const alleleSeq = rec.ALLELE && rec.ALLELE !== "." ? rec.ALLELE : "";
    const parsedLength = Number(rec.LENGTH) || alleleSeq.length || 0;
    const motif = rec.MOTIF || locusMeta.Motif || "NA";

    const track = parseDSString(rec.DS, motif);
    const { methTagStr, meanMethStr } = decodeMethylation(alleleSeq, rec.MV, rec.MA);

    const tagParts = [haplotag, strand].filter(Boolean).join(", ");
    const displayId = tagParts ? `${readId} (${tagParts})` : readId;

    const uniqueKey = samples[readId] ? `${readId}_${rowIdx}` : readId;
    samples[uniqueKey] = {
      SampleID: displayId,
      ReadID: readId,
      Haplotag: haplotag,
      Strand: strand,
      Motif: motif,
      alleleLen1: parsedLength,
      alleleLen2: 0,
      trackLengths: [parsedLength],
      sequences: [], // Dropped after CG extraction to keep RAM low
      parsedDecomp: [track],
      Meth_tag: methTagStr,
      Mean_meth: meanMethStr,
      Pathogenicity: "NA",
      Inheritance: "NA",
      AllelePathogenicity: []
    };

    readOrder.push(uniqueKey);
    if (parsedLength > maxAlleleLen) maxAlleleLen = parsedLength;
  });

  return {
    Chrom: locusMeta.Chrom,
    Start: locusMeta.Start,
    End: locusMeta.End,
    ID: fileName ? `${fileName} (${locusMeta.Chrom}:${locusMeta.Start}-${locusMeta.End})` : locusMeta.ID,
    Motif: locusMeta.Motif,
    samples,
    readOrder,
    refTrack: { motifs: [], lengths: [], copies: [] },
    maxAlleleLen: maxAlleleLen || 100,
    overviewLoaded: true
  };
}