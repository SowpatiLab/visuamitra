// Apply controlled visual jitter to overlapping coordinates
export const applyJitter = (val, spread = 0.5) => (val !== null && val !== undefined ? val + (Math.random() - 0.5) * spread : val);

export const parseMethylationValues = (val) => {
  if (val === undefined || val === null || val === "" || val === "NA" || val === "." || val === ".,.") {
    return [0, 0];
  }
  let parsed = val;
  if (typeof val === "string" && val.includes("[")) {
    try { 
      parsed = JSON.parse(val.replace(/'/g, '"')); 
    } catch { 
      parsed = val; 
    }
  }
  if (Array.isArray(parsed)) {
    let m1 = Number(parsed[0] || 0);
    let m2 = Number(parsed[1] || m1 || 0);
    return [m1, m2];
  }
  if (typeof parsed === "string" && parsed.includes("|")) {
    const parts = parsed.split("|");
    return [Number(parts[0]?.trim() || 0), Number(parts[1]?.trim() || 0)];
  }
  const num = Number(parsed || 0);
  return [num, num];
};

export const extractMotifName = (str) => {
  if (!str || typeof str !== "string") return null;
  const cleaned = str.replace(/[^a-zA-Z0-9-:_]/g, "");
  if (cleaned.includes("-")) return cleaned.split("-")[0].trim();
  if (cleaned.includes(":")) return cleaned.split(":")[0].trim();
  const match = cleaned.match(/[A-Za-z]+/);
  return match ? match[0] : null;
};

export const extractPositiveNumber = (val) => {
  if (val === null || val === undefined) return null;
  if (typeof val === "number") return isNaN(val) || val <= 0 ? null : val;
  
  const str = String(val).trim();
  if (str === "" || str === "NA" || str === "." || str === ".," || str === ".,." || str === "None") return null;

  const matches = str.match(/\d+(?:\.\d+)?/g);
  if (!matches) return null;
  
  const num = parseFloat(matches[matches.length - 1]);
  return isNaN(num) || num <= 0 ? null : num;
};

export const parseLpmValue = (val) => {
  if (val === null || val === undefined || val === "" || val === "NA" || val === "." || val === ".,.") {
    return [null, null];
  }

  let parsed = val;
  if (typeof val === "string" && (val.includes("[") || val.includes("{"))) {
    try {
      parsed = JSON.parse(val.replace(/'/g, '"'));
    } catch {
      parsed = val;
    }
  }

  if (Array.isArray(parsed)) {
    let a1 = extractPositiveNumber(parsed[0]);
    let a2 = extractPositiveNumber(parsed[1]);

    if (a1 === null && a2 !== null) a1 = a2;
    if (a2 === null && a1 !== null) a2 = a1;

    return [a1, a2];
  }

  if (typeof parsed === "string") {
    const alleleSegments = parsed.split(/[,|/]+/);
    
    let a1 = extractPositiveNumber(alleleSegments[0]);
    let a2 = alleleSegments[1] ? extractPositiveNumber(alleleSegments[1]) : null;

    if (a1 === null && a2 !== null) a1 = a2;
    if (a2 === null && a1 !== null) a2 = a1;

    return [a1, a2];
  }

  const single = extractPositiveNumber(parsed);
  return [single, single];
};

export const extractLpmFromDecompTrack = (track) => {
  if (!track) return null;
  const candidateValues = [];
  
  const check = (v) => {
    const num = extractPositiveNumber(v);
    if (num !== null) candidateValues.push(num);
  };

  check(track.lpm);
  check(track.copies);
  check(track.count);
  check(track.length);
  check(track.repeats);

  if (Array.isArray(track.copies)) track.copies.forEach(check);
  if (Array.isArray(track.motifs)) {
    track.motifs.forEach(m => {
      if (typeof m === "object" && m !== null) {
        check(m.copies ?? m.count ?? m.lpm ?? m.length);
      } else {
        check(m);
      }
    });
  }

  return candidateValues.length > 0 ? Math.max(...candidateValues) : null;
};