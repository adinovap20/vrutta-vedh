"use strict";

const Prosody = require("../js/prosody.js");
const VruttaDB = require("../js/vrutta-db.js");
const Kavya = require("../js/kavya.js");

const POPULAR_BAHAR_IDS = [
  "ramal_musamman_mahzuf",
  "hazaj_musamman_salim",
  "hazaj_musamman_mahzuf",
  "mutaqarib_musamman_salim",
  "ramal_musamman_makhbun_maqtu",
  "muzare_musamman_akhrab_makfuf_mahzuf",
  "muzare_musamman_akhrab",
  "khafif_musaddas_makhbun",
  "kamil_musamman_salim",
  "mutadarik_musamman_salim",
  "rajaz_musamman_salim",
  "hazaj_musaddas_mahzuf",
];

const SIGN_TO_VOWEL = {
  "\u093E": "आ", // ा
  "\u093F": "इ", // ि
  "\u0940": "ई", // ी
  "\u0941": "उ", // ु
  "\u0942": "ऊ", // ू
  "\u0943": "ऋ", // ृ
  "\u0944": "ॠ", // ॄ
  "\u0945": "ॲ", // ॅ
  "\u0946": "ऎ", // ॆ
  "\u0947": "ए", // े
  "\u0948": "ऐ", // ै
  "\u0949": "ऑ", // ॉ
  "\u094A": "ऒ", // ॊ
  "\u094B": "ओ", // ो
  "\u094C": "औ", // ौ
  "\u0962": "ऌ", // ॢ
  "\u0963": "ॡ", // ॣ
};

const INDEPENDENT_VOWELS = new Set([
  "अ", "आ", "इ", "ई", "उ", "ऊ", "ऋ", "ॠ", "ऌ", "ॡ",
  "ए", "ऐ", "ओ", "औ", "ॲ", "ऍ", "ऑ", "ऎ", "ऒ",
]);

const TRAILING_MARKS = new Set(["\u0901", "\u0902", "\u0903"]); // ँ, ं, ः
const HALANT = "\u094D";
const NUKTA = "\u093C";
const JOINERS = new Set(["\u200C", "\u200D"]);

function weightsToLg(weights, separator = " ") {
  return weights.map((w) => (w === 2 ? "गा" : "ल")).join(separator);
}

function sumWeights(weights) {
  return weights.reduce((acc, w) => acc + w, 0);
}

function cleanLinePrefix(rawLine) {
  if (typeof rawLine !== "string") return "";
  return rawLine
    .normalize("NFC")
    .trim()
    .replace(/^\s*(?:[०-९0-9]+[.)\-:]|[-*•])\s+/, "")
    .trim();
}

function splitNonEmptyLines(rawText) {
  if (typeof rawText !== "string") return [];
  return rawText
    .normalize("NFC")
    .split(/\r?\n/)
    .map(cleanLinePrefix)
    .filter((l) => l.length > 0 && Kavya.tokenizeLine(l).length > 0);
}

/**
 * Parses a custom Laghu-Guru pattern string such as:
 * - "212221222122212"
 * - "2122 2122 2122 212"
 * - "गा ल गा गा | गा ल गा गा | गा ल गा गा | गा ल गा"
 * - "गालगागा गालगागा गालगागा गालगा"
 */
function parseCustomPattern(raw) {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Must only contain pattern tokens and whitespace/separators
  const strippedSeparators = trimmed.replace(/[\s|/·,\-–—+]+/g, "");
  if (!strippedSeparators) return null;

  const weights = [];
  let i = 0;
  const chars = Array.from(strippedSeparators);

  while (i < chars.length) {
    const ch = chars[i];
    if (ch === "2") {
      weights.push(2);
      i += 1;
    } else if (ch === "1") {
      weights.push(1);
      i += 1;
    } else if (ch === "ल") {
      weights.push(1);
      i += 1;
    } else if (ch === "ग") {
      if (i + 1 < chars.length && chars[i + 1] === "\u093E") {
        weights.push(2);
        i += 2;
      } else {
        weights.push(2);
        i += 1;
      }
    } else {
      return null;
    }
  }

  if (weights.length < 4) return null;
  return weights;
}

/**
 * Resolves a bahar by id, Marathi name, or custom pattern string.
 */
function resolveBahar(queryOrId) {
  if (!queryOrId || typeof queryOrId !== "string") return null;
  const trimmed = queryOrId.normalize("NFC").trim();
  if (!trimmed) return null;

  const allMeters = VruttaDB.getMeters();

  // 1. Exact ID match
  const byId = allMeters.find((m) => m.id === trimmed);
  if (byId) return byId;

  // 2. Exact Marathi name match (prefer ghazal category)
  const ghazals = allMeters.filter((m) => m.category === "ghazal");
  const exactGhazal = ghazals.find((m) => m.name === trimmed);
  if (exactGhazal) return exactGhazal;
  const exactAny = allMeters.find((m) => m.name === trimmed);
  if (exactAny) return exactAny;

  // 3. Custom Laghu-Guru pattern string
  const customWeights = parseCustomPattern(trimmed);
  if (customWeights) {
    const numStr = customWeights.join("");
    return {
      id: `custom:${numStr}`,
      name: `कस्टम बहर (${weightsToLg(customWeights, "")})`,
      category: "ghazal",
      categoryLabel: VruttaDB.CATEGORY_LABELS.ghazal,
      matchType: "pattern",
      patterns: [numStr],
      compiledPatterns: [customWeights],
      yati: [],
      optionalYati: [],
      allowAntyaGuru: true,
      ganaInfo: weightsToLg(customWeights, " "),
      description: `${customWeights.length} अक्षरी (${sumWeights(customWeights)} मात्रा) कस्टम ल–गा आकृतीबंध.`,
      isCustom: true,
    };
  }

  // 4. Partial / fuzzy Marathi name or id match (preferring ghazal bahars)
  const qLower = trimmed.toLowerCase();
  const ghazalMatch =
    ghazals.find((m) => m.name.toLowerCase().includes(qLower) || m.id.toLowerCase().includes(qLower)) ||
    null;
  if (ghazalMatch) return ghazalMatch;

  return (
    allMeters.find((m) => m.name.toLowerCase().includes(qLower) || m.id.toLowerCase().includes(qLower)) ||
    null
  );
}

function formatMeterSummary(meter) {
  const isPopular = POPULAR_BAHAR_IDS.includes(meter.id);
  const patternVariants =
    meter.matchType === "pattern" && meter.compiledPatterns
      ? meter.compiledPatterns.map((p) => ({
          patternNumbers: p.join(""),
          patternLg: weightsToLg(p, " "),
          aksharaCount: p.length,
          matraCount: sumWeights(p),
        }))
      : [];

  return {
    id: meter.id,
    name: meter.name,
    category: meter.category,
    categoryLabel: meter.categoryLabel,
    popular: isPopular,
    ganaInfo: meter.ganaInfo || "",
    description: meter.description || "",
    yati: meter.yati || [],
    optionalYati: meter.optionalYati || [],
    allowAntyaGuru: Boolean(meter.allowAntyaGuru),
    variants: patternVariants,
  };
}

/**
 * Lists ghazal bahars (and optionally other meters) with filtering.
 */
function listBahars({ query = "", akshara_count = null, popular_only = false, include_all_meters = false } = {}) {
  const meters = VruttaDB.getMeters().filter((m) =>
    include_all_meters ? true : m.category === "ghazal"
  );

  const q = typeof query === "string" ? query.normalize("NFC").trim().toLowerCase() : "";
  const targetAk = Number.isInteger(akshara_count) ? akshara_count : null;

  let filtered = meters.filter((m) => {
    if (popular_only && !POPULAR_BAHAR_IDS.includes(m.id)) return false;
    if (targetAk !== null) {
      if (m.matchType === "pattern" && m.compiledPatterns) {
        const matchesLen = m.compiledPatterns.some((p) => p.length === targetAk);
        if (!matchesLen) return false;
      } else if (m.aksharaCount !== targetAk) {
        return false;
      }
    }
    if (q) {
      const hay = `${m.id} ${m.name} ${m.ganaInfo || ""} ${m.description || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  // Sort popular bahars first in curated order
  filtered.sort((a, b) => {
    const idxA = POPULAR_BAHAR_IDS.indexOf(a.id);
    const idxB = POPULAR_BAHAR_IDS.indexOf(b.id);
    const rankA = idxA === -1 ? 999 : idxA;
    const rankB = idxB === -1 ? 999 : idxB;
    if (rankA !== rankB) return rankA - rankB;
    return a.name.localeCompare(b.name, "mr");
  });

  return {
    count: filtered.length,
    bahars: filtered.map(formatMeterSummary),
  };
}

/**
 * Builds a slot-by-slot composition blueprint for a bahar.
 */
function getBaharGuide(baharInput) {
  const meter = resolveBahar(baharInput);
  if (!meter) {
    return {
      found: false,
      error: `Bahar "${baharInput}" not found. Call list_ghazal_bahars to inspect valid bahar IDs or pass a pattern like "2122 2122 2122 212".`,
    };
  }

  const summary = formatMeterSummary(meter);
  const yatiSet = new Set(meter.yati || []);
  const optYatiSet = new Set(meter.optionalYati || []);

  const detailedVariants = summary.variants.map((v) => {
    const weights = v.patternNumbers.split("").map((ch) => (ch === "2" ? 2 : 1));
    const slots = weights.map((w, idx) => {
      const pos = idx + 1;
      return {
        position: pos,
        weight: w,
        label: w === 2 ? "गा (2)" : "ल (1)",
        mandatoryYatiAfter: yatiSet.has(pos),
        optionalYatiAfter: optYatiSet.has(pos),
      };
    });

    // Group into readable segments along yati or optionalYati if present
    const splitPoints = (meter.yati && meter.yati.length > 0 ? meter.yati : meter.optionalYati || [])
      .filter((p) => p > 0 && p < weights.length)
      .sort((a, b) => a - b);

    const segments = [];
    let start = 0;
    for (const sp of splitPoints) {
      segments.push({
        range: `${start + 1}-${sp}`,
        patternLg: weightsToLg(weights.slice(start, sp), " "),
        patternNumbers: weights.slice(start, sp).join(""),
      });
      start = sp;
    }
    segments.push({
      range: `${start + 1}-${weights.length}`,
      patternLg: weightsToLg(weights.slice(start), " "),
      patternNumbers: weights.slice(start).join(""),
    });

    return {
      ...v,
      segments,
      slots,
    };
  });

  const tips = [];
  if (meter.yati && meter.yati.length > 0) {
    tips.push(
      `Mandatory Yati (word boundary pause) after akshara position(s): ${meter.yati.join(", ")}. Do NOT let a word cross these positions.`
    );
  } else if (meter.optionalYati && meter.optionalYati.length > 0) {
    tips.push(
      `Natural foot/arakan pauses occur at akshara position(s): ${meter.optionalYati.join(", ")} (helpful for clean musical flow, though not strictly penalized).`
    );
  }
  tips.push(
    "Keep Qafiya + Radif weights aligned to the very end of the pattern across both Matla lines and every even (Sani) line."
  );
  tips.push(
    "Use analyze_word_prosody before placing words with conjuncts (जोडाक्षरे), anusvara (अं), or visarga (अः)."
  );

  return {
    found: true,
    ...summary,
    variants: detailedVariants,
    compositionTips: tips,
  };
}

/**
 * Analyzes one or more Marathi words with VruttaProsody.
 */
function analyzeWords(wordsInput) {
  let wordList = [];
  if (Array.isArray(wordsInput)) {
    wordList = wordsInput
      .flatMap((w) => (typeof w === "string" ? w.trim().split(/\s+/) : []))
      .filter(Boolean);
  } else if (typeof wordsInput === "string") {
    wordList = wordsInput.normalize("NFC").trim().split(/\s+/).filter(Boolean);
  }

  if (wordList.length === 0) {
    return {
      valid: false,
      error: "Provide at least one Marathi word in Devanagari.",
      words: [],
    };
  }

  const results = wordList.map((raw) => {
    const res = Prosody.analyzeWord(raw);
    if (!res.valid) {
      return {
        input: raw,
        valid: false,
        error: res.error,
      };
    }
    const primary = res.candidates[0];
    return {
      input: raw,
      word: res.word,
      valid: true,
      aksharaCount: primary.aksharas.length,
      matraCount: primary.matraCount,
      primaryAksharas: primary.aksharas,
      primaryWeights: primary.weights,
      primaryPatternLg: primary.patternLg,
      primaryPatternNumbers: primary.weights.join(""),
      isAmbiguous: res.candidates.length > 1,
      candidates: res.candidates.map((c) => ({
        rank: c.rank,
        label: c.label,
        aksharas: c.aksharas,
        weights: c.weights,
        patternLg: c.patternLg,
        matraCount: c.matraCount,
        note: c.note,
        reasons: c.reasons,
      })),
    };
  });

  return {
    valid: results.some((r) => r.valid),
    count: results.length,
    words: results,
  };
}

/**
 * Decomposes an orthographic akshara into phonetic components for Qafiya comparison.
 */
function aksharaToPhoneticUnit(aksharaText) {
  const chars = Array.from(aksharaText);
  let i = 0;
  let consonantParts = [];
  let vowel = "";
  let implicitA = false;
  let marks = [];
  let endsWithHalant = false;

  if (chars.length === 0) {
    return { consonantBase: "", vowel: "", implicitA: false, marks: "" };
  }

  if (INDEPENDENT_VOWELS.has(chars[0])) {
    vowel = chars[0] === "ऍ" ? "ॲ" : chars[0];
    i = 1;
  } else {
    while (i < chars.length) {
      const ch = chars[i];
      if (SIGN_TO_VOWEL[ch]) {
        vowel = SIGN_TO_VOWEL[ch];
        i += 1;
      } else if (TRAILING_MARKS.has(ch)) {
        marks.push(ch);
        i += 1;
      } else if (ch === HALANT) {
        if (i === chars.length - 1) {
          endsWithHalant = true;
          marks.push(ch);
        }
        i += 1;
      } else if (JOINERS.has(ch)) {
        i += 1;
      } else if (ch === NUKTA) {
        consonantParts.push(ch);
        i += 1;
      } else {
        consonantParts.push(ch);
        i += 1;
      }
    }
    if (!vowel && !endsWithHalant && consonantParts.length > 0) {
      vowel = "अ";
      implicitA = true;
    }
  }

  while (i < chars.length) {
    if (TRAILING_MARKS.has(chars[i])) {
      marks.push(chars[i]);
    }
    i += 1;
  }

  return {
    consonantBase: consonantParts.join(""),
    vowel,
    implicitA,
    marks: marks.sort().join(""),
  };
}

function wordToPhoneticUnits(word) {
  const norm = Prosody.normalizeWord(word);
  if (!norm) return { word: "", units: [] };
  const segs = Prosody.segmentAksharas(norm);
  return {
    word: norm,
    units: segs.map((s) => aksharaToPhoneticUnit(s.text)),
  };
}

/**
 * Compares two Marathi qafiya words phonetically.
 */
function compareQafiyaWords(wordA, wordB) {
  const pA = wordToPhoneticUnits(wordA);
  const pB = wordToPhoneticUnits(wordB);

  if (!pA.word || !pB.word || pA.units.length === 0 || pB.units.length === 0) {
    return {
      rhyming: false,
      duplicate: false,
      quality: "invalid",
      sharedUnits: 0,
      sharedDescription: "",
    };
  }

  if (pA.word === pB.word) {
    return {
      rhyming: true,
      duplicate: true,
      quality: "duplicate",
      sharedUnits: pA.units.length * 2,
      sharedDescription: pA.word,
    };
  }

  const lastA = pA.units[pA.units.length - 1];
  const lastB = pB.units[pB.units.length - 1];

  if (lastA.marks !== lastB.marks || lastA.vowel !== lastB.vowel) {
    return {
      rhyming: false,
      duplicate: false,
      quality: "mismatch",
      sharedUnits: 0,
      sharedDescription: "",
    };
  }

  if (lastA.consonantBase !== lastB.consonantBase) {
    if (lastA.implicitA && lastB.implicitA) {
      // Different consonants ending in inherent 'अ' (e.g., घर vs मन) do NOT rhyme
      return {
        rhyming: false,
        duplicate: false,
        quality: "mismatch",
        sharedUnits: 0,
        sharedDescription: "",
      };
    }
    // Same explicit ending vowel only (e.g., नदी vs कधी)
    return {
      rhyming: true,
      duplicate: false,
      quality: "weak_vowel_only",
      sharedUnits: 1,
      sharedDescription: `${lastA.vowel}${lastA.marks}`,
    };
  }

  // Last akshara consonantBase, vowel, and marks all match
  let sharedUnits =
    (lastA.consonantBase ? 1 : 0) +
    (lastA.vowel ? 1 : 0) +
    (lastA.marks ? 1 : 0);
  const descParts = [`${lastA.consonantBase}${lastA.implicitA ? "(अ)" : lastA.vowel}${lastA.marks}`];

  let k = 1;
  while (pA.units.length - 1 - k >= 0 && pB.units.length - 1 - k >= 0) {
    const uA = pA.units[pA.units.length - 1 - k];
    const uB = pB.units[pB.units.length - 1 - k];
    if (uA.vowel !== uB.vowel || uA.marks !== uB.marks) {
      break;
    }
    sharedUnits += (uA.vowel ? 1 : 0) + (uA.marks ? 1 : 0);
    if (uA.consonantBase === uB.consonantBase) {
      if (uA.consonantBase) {
        sharedUnits += 1;
        descParts.unshift(`${uA.consonantBase}${uA.implicitA ? "(अ)" : uA.vowel}${uA.marks}`);
        k += 1;
      } else {
        descParts.unshift(`${uA.vowel}${uA.marks}`);
        k += 1;
      }
    } else {
      descParts.unshift(`${uA.vowel}${uA.marks}`);
      break;
    }
  }

  const quality = sharedUnits >= 3 ? "strong" : "valid";
  return {
    rhyming: true,
    duplicate: false,
    quality,
    sharedUnits,
    sharedDescription: descParts.join(" + "),
  };
}

/**
 * Computes candidate Laghu-Guru weight sequences for a short phrase (e.g. qafiya + radif).
 * Uses Kavya.analyzeForMeter or word candidates to get natural primary & alternative readings.
 */
function getPhraseWeightVariants(phrase) {
  const words = Kavya.tokenizeLine(phrase);
  if (words.length === 0) return [];

  const wordAnalyses = words.map((w) => Prosody.analyzeWord(w.word));
  if (wordAnalyses.some((a) => !a.valid)) return [];

  let combos = [{ weights: [], aksharas: [], score: 1.0 }];
  for (let i = 0; i < wordAnalyses.length; i += 1) {
    const anal = wordAnalyses[i];
    const next = [];
    for (const c of combos) {
      for (let idx = 0; idx < anal.candidates.length; idx += 1) {
        const cand = anal.candidates[idx];
        const factor = idx === 0 ? 1.0 : 0.45 - idx * 0.1;
        next.push({
          weights: c.weights.concat(cand.weights),
          aksharas: c.aksharas.concat(cand.aksharas),
          score: c.score * Math.max(0.15, factor),
          isPrimary: (c.isPrimary !== false) && idx === 0,
        });
      }
    }
    combos = next.sort((a, b) => b.score - a.score).slice(0, 16);
  }

  const seen = new Set();
  const deduped = [];
  for (const c of combos) {
    const key = c.weights.join("");
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push({
      weights: c.weights,
      patternNumbers: key,
      patternLg: weightsToLg(c.weights, " "),
      aksharas: c.aksharas,
      isPrimary: Boolean(c.isPrimary),
    });
  }
  return deduped;
}

/**
 * Verifies a proposed radif + qafiya list (optionally against a target bahar).
 */
function checkQafiyaRadif({ qafiyas = [], radif = "", bahar = "" } = {}) {
  if (!Array.isArray(qafiyas) || qafiyas.length < 2) {
    return {
      valid: false,
      errors: ["Provide at least 2 candidate qafiya words to verify rhyme consistency."],
      warnings: [],
    };
  }

  const cleanRadif = typeof radif === "string" ? radif.normalize("NFC").trim() : "";
  const radifWords = cleanRadif ? Kavya.tokenizeLine(cleanRadif).map((w) => w.word) : [];
  const errors = [];
  const warnings = [];

  const cleanedQafiyas = qafiyas.map((q) => Prosody.normalizeWord(String(q || "")));
  const anchor = cleanedQafiyas[0];
  const seenWords = new Map();
  const qafiyaAnalyses = [];

  for (let i = 0; i < cleanedQafiyas.length; i += 1) {
    const qWord = cleanedQafiyas[i];
    if (!qWord) {
      errors.push(`Qafiya #${i + 1} is empty or contains no Devanagari letters.`);
      continue;
    }

    let duplicateOfIndex = null;
    if (seenWords.has(qWord)) {
      duplicateOfIndex = seenWords.get(qWord);
      warnings.push(
        `Duplicate qafiya word "${qWord}" at #${i + 1} (already used at #${duplicateOfIndex + 1}). Use distinct qafiya words across shers unless using a true homonym (ऐब-ए-तकरार टाळा).`
      );
    } else {
      seenWords.set(qWord, i);
    }

    const rhymeVsAnchor = i === 0
      ? { rhyming: true, duplicate: false, quality: "anchor", sharedDescription: "" }
      : compareQafiyaWords(anchor, qWord);

    if (i > 0 && !rhymeVsAnchor.rhyming) {
      errors.push(
        `Qafiya "${qWord}" (#${i + 1}) does not rhyme with anchor "${anchor}" (#1).`
      );
    } else if (rhymeVsAnchor.quality === "weak_vowel_only") {
      warnings.push(
        `Weak vowel-only rhyme between "${anchor}" and "${qWord}" (only ending vowel "${rhymeVsAnchor.sharedDescription}" matches). Prefer matching consonant+vowel (e.g. रात/बात or नदी/सदी).`
      );
    }

    const phrase = radifWords.length > 0 ? `${qWord} ${radifWords.join(" ")}` : qWord;
    const variants = getPhraseWeightVariants(phrase);
    const primary = variants[0] || null;

    qafiyaAnalyses.push({
      index: i + 1,
      qafiya: qWord,
      endingPhrase: phrase,
      rhymeOk: rhymeVsAnchor.rhyming,
      rhymeQuality: rhymeVsAnchor.quality,
      sharedSuffix: rhymeVsAnchor.sharedDescription,
      duplicateOfIndex: duplicateOfIndex !== null ? duplicateOfIndex + 1 : null,
      primaryPatternLg: primary ? primary.patternLg : "",
      primaryPatternNumbers: primary ? primary.patternNumbers : "",
      weightVariants: variants,
    });
  }

  // Check prosodic weight consistency across all (qafiya + radif) phrases
  const validWithVariants = qafiyaAnalyses.filter((q) => q.weightVariants.length > 0);
  let commonTailPattern = null;
  if (validWithVariants.length >= 2) {
    const firstPatterns = validWithVariants[0].weightVariants.map((v) => v.patternNumbers);
    const sharedPatterns = firstPatterns.filter((pat) =>
      validWithVariants.every((qa) => qa.weightVariants.some((v) => v.patternNumbers === pat))
    );

    if (sharedPatterns.length > 0) {
      // Prefer the one matching primary of anchor if available
      commonTailPattern = sharedPatterns[0];
    } else {
      const primaryPatterns = validWithVariants.map(
        (qa) => `${qa.qafiya} (${qa.primaryPatternLg})`
      );
      errors.push(
        `Prosodic weight mismatch across qafiyas! Every (qafiya + radif) must share the exact same Laghu-Guru weight: ${primaryPatterns.join(", ")}.`
      );
    }
  } else if (validWithVariants.length === 1) {
    commonTailPattern = validWithVariants[0].primaryPatternNumbers;
  }

  // Check compatibility with target Bahar if provided
  let baharCompatibility = null;
  if (bahar && typeof bahar === "string" && bahar.trim()) {
    const meter = resolveBahar(bahar);
    if (!meter) {
      errors.push(`Target bahar "${bahar}" could not be resolved.`);
    } else if (meter.matchType === "pattern" && meter.compiledPatterns && commonTailPattern) {
      const compatiblePrefixes = [];
      for (const targetWeights of meter.compiledPatterns) {
        const targetStr = targetWeights.join("");
        if (targetStr.endsWith(commonTailPattern)) {
          const prefixWeights = targetWeights.slice(0, targetWeights.length - commonTailPattern.length);
          compatiblePrefixes.push({
            fullPatternLg: weightsToLg(targetWeights, " "),
            tailPatternLg: weightsToLg(commonTailPattern.split("").map(Number), " "),
            remainingPrefixAksharas: prefixWeights.length,
            remainingPrefixMatras: sumWeights(prefixWeights),
            remainingPrefixLg: weightsToLg(prefixWeights, " "),
            remainingPrefixNumbers: prefixWeights.join(""),
          });
        }
      }

      if (compatiblePrefixes.length > 0) {
        baharCompatibility = {
          compatible: true,
          baharId: meter.id,
          baharName: meter.name,
          matchingVariants: compatiblePrefixes,
        };
      } else {
        const expectedTails = meter.compiledPatterns
          .map((p) => weightsToLg(p.slice(-Math.min(p.length, commonTailPattern.length)), " "))
          .join(" OR ");
        errors.push(
          `(qafiya + radif) has weights "${weightsToLg(commonTailPattern.split("").map(Number), " ")}" (${commonTailPattern}), which does NOT match the end of ${meter.name} (expected ending: ${expectedTails}). Adjust your radif or qafiya meter.`
        );
        baharCompatibility = {
          compatible: false,
          baharId: meter.id,
          baharName: meter.name,
          matchingVariants: [],
        };
      }
    }
  }

  return {
    valid: errors.length === 0,
    radif: cleanRadif,
    isGhairMuraddaf: radifWords.length === 0,
    commonTailPatternNumbers: commonTailPattern,
    commonTailPatternLg: commonTailPattern
      ? weightsToLg(commonTailPattern.split("").map(Number), " ")
      : "",
    baharCompatibility,
    qafiyaAnalyses,
    errors,
    warnings,
  };
}

function tokenizePhraseWords(phrase) {
  if (!phrase || typeof phrase !== "string") return [];
  return Kavya.tokenizeLine(phrase).map((w) => w.word);
}

function matchLineRadifAndQafiya(rawLine, radifWords) {
  const lineWords = tokenizePhraseWords(rawLine);
  if (lineWords.length === 0) {
    return { radifMatched: false, qafiya: null, lineWords };
  }

  if (radifWords.length === 0) {
    return {
      radifMatched: true,
      qafiya: lineWords[lineWords.length - 1],
      lineWords,
    };
  }

  if (lineWords.length <= radifWords.length) {
    return {
      radifMatched: false,
      qafiya: null,
      lineWords,
    };
  }

  const tail = lineWords.slice(-radifWords.length);
  const radifMatched = tail.every((w, idx) => w === radifWords[idx]);
  const qafiya = radifMatched ? lineWords[lineWords.length - 1 - radifWords.length] : null;
  return { radifMatched, qafiya, lineWords };
}

function buildSlotDiffs(lineDiag) {
  if (!lineDiag || !Array.isArray(lineDiag.aksharaChecks)) return [];
  const diffs = [];
  for (let i = 0; i < lineDiag.aksharaChecks.length; i += 1) {
    const chk = lineDiag.aksharaChecks[i];
    const ak = lineDiag.aksharas[i] || "?";
    if (!chk.matched || chk.relaxedAntya) {
      diffs.push({
        position: i + 1,
        akshara: ak,
        actual: chk.actualWeight === 2 ? "गा (2)" : "ल (1)",
        expected:
          chk.expectedWeight === null
            ? "अतिरिक्त अक्षर (extra)"
            : chk.expectedWeight === 2
            ? "गा (2)"
            : "ल (1)",
        relaxedAntya: Boolean(chk.relaxedAntya),
        explanation: chk.explanation,
      });
    }
  }
  return diffs;
}

/**
 * Checks a single misra against a target bahar and optional role/radif/qafiya constraints.
 */
function checkMisra({
  line,
  bahar,
  line_role = "any",
  radif = undefined,
  expected_qafiya = undefined,
  strict_antya = false,
} = {}) {
  const cleanedLine = cleanLinePrefix(line);
  if (!cleanedLine) {
    return {
      valid: false,
      error: "Provide a non-empty Marathi Devanagari misra (line).",
    };
  }

  const meter = resolveBahar(bahar);
  if (!meter) {
    return {
      valid: false,
      error: `Bahar "${bahar}" not found. Call list_ghazal_bahars to inspect valid IDs.`,
    };
  }

  const analysis = Kavya.analyzeForMeter(cleanedLine, meter);
  if (!analysis.valid) {
    return {
      valid: false,
      error: analysis.error || "Could not analyze line.",
    };
  }

  const lineDiag = analysis.lines[0];
  const slotDiffs = buildSlotDiffs(lineDiag);
  const nonAntyaDiffs = slotDiffs.filter((d) => !d.relaxedAntya);
  const hasAntyaRelaxation = slotDiffs.some((d) => d.relaxedAntya);
  const yatiBreaks = (lineDiag.yatiChecks || []).filter((y) => !y.respected);

  const exactMatch =
    nonAntyaDiffs.length === 0 &&
    !hasAntyaRelaxation &&
    yatiBreaks.length === 0 &&
    lineDiag.lineMismatchReasons.length === 0;
  const matched =
    nonAntyaDiffs.length === 0 &&
    yatiBreaks.length === 0 &&
    lineDiag.lineMismatchReasons.length === 0 &&
    (!strict_antya || !hasAntyaRelaxation);

  const errors = [];
  const warnings = [];

  if (!matched) {
    if (lineDiag.lineMismatchReasons.length > 0) {
      errors.push(...lineDiag.lineMismatchReasons);
    }
    if (yatiBreaks.length > 0) {
      for (const yb of yatiBreaks) {
        errors.push(`Yati break at ${yb.position} (${yb.unit}): ${yb.explanation}`);
      }
    }
    if (strict_antya && hasAntyaRelaxation) {
      errors.push(
        "Last akshara used paadanta Laghu/Guru liberty, which is disallowed when strict_antya is true."
      );
    }
  } else if (hasAntyaRelaxation) {
    warnings.push(
      "Last akshara uses paadanta Laghu/Guru liberty (पादान्त सवलत). Ensure all rhyming lines end consistently."
    );
  }

  // Optional rhyme / radif check for the misra
  let rhymeCheck = null;
  const radifWords = typeof radif === "string" ? tokenizePhraseWords(radif) : null;
  if (radifWords !== null || expected_qafiya) {
    rhymeCheck = { role: line_role };
    if (line_role === "ula") {
      if (radifWords && radifWords.length > 0) {
        const res = matchLineRadifAndQafiya(cleanedLine, radifWords);
        rhymeCheck.radifAvoided = !res.radifMatched;
        if (res.radifMatched) {
          warnings.push(
            `This line has role "ula" (odd line after Matla), so it should normally NOT end with the radif "${radifWords.join(" ")}".`
          );
        }
      }
    } else if (radifWords !== null) {
      const res = matchLineRadifAndQafiya(cleanedLine, radifWords);
      rhymeCheck.radifMatched = res.radifMatched;
      rhymeCheck.extractedQafiya = res.qafiya;
      if (!res.radifMatched) {
        errors.push(
          `Expected line to end with radif "${radifWords.join(" ")}" (preceded by a qafiya word).`
        );
      } else if (expected_qafiya) {
        const cleanExp = Prosody.normalizeWord(expected_qafiya);
        const cmp = compareQafiyaWords(cleanExp, res.qafiya || "");
        rhymeCheck.qafiyaMatchesExpected = cmp.rhyming;
        rhymeCheck.qafiyaQuality = cmp.quality;
        if (!cmp.rhyming) {
          errors.push(
            `Extracted qafiya "${res.qafiya}" does not rhyme with expected qafiya "${cleanExp}".`
          );
        }
      }
    }
  }

  return {
    valid: errors.length === 0,
    matched,
    exactMatch,
    bahar: {
      id: meter.id,
      name: meter.name,
      ganaInfo: meter.ganaInfo || "",
    },
    line: cleanedLine,
    matchPercent: lineDiag.matchPercent,
    statusLabel: lineDiag.statusLabel,
    expectedPatternLg: lineDiag.expectedLabel,
    actualPatternLg: weightsToLg(lineDiag.weights, " "),
    aksharaCount: lineDiag.totalAksharas,
    matraCount: lineDiag.totalMatras,
    aksharaWeights: lineDiag.aksharas.map((ak, i) => ({
      position: i + 1,
      akshara: ak,
      weight: lineDiag.weights[i] === 2 ? "गा (2)" : "ल (1)",
    })),
    slotDiffs,
    yatiBreaks,
    aghataNotes: lineDiag.aghataNotes,
    rhymeCheck,
    errors,
    warnings,
  };
}

function inferRadifFromMatla(line0Words, line1Words) {
  let k = 0;
  const maxCommon = Math.min(line0Words.length, line1Words.length) - 1;
  while (
    k < maxCommon &&
    line0Words[line0Words.length - 1 - k] === line1Words[line1Words.length - 1 - k]
  ) {
    k += 1;
  }
  if (k <= 0) return [];
  return line0Words.slice(line0Words.length - k);
}

/**
 * Full end-to-end validation of a Marathi ghazal (meter + yati + matla + sher + radif + qafiya + maqta).
 */
function validateGhazal({
  ghazal,
  bahar = "",
  radif = undefined,
  takhallus = "",
  strict_antya = false,
} = {}) {
  const lines = splitNonEmptyLines(ghazal);
  if (lines.length === 0) {
    return {
      valid: false,
      errors: ["Provide non-empty Marathi Devanagari ghazal lines."],
      warnings: [],
    };
  }

  const normalizedText = lines.join("\n");
  let meter = null;
  let autoDetected = false;

  if (bahar && typeof bahar === "string" && bahar.trim()) {
    meter = resolveBahar(bahar);
    if (!meter) {
      return {
        valid: false,
        errors: [`Bahar "${bahar}" not found. Call list_ghazal_bahars to inspect valid bahars.`],
        warnings: [],
      };
    }
  } else {
    autoDetected = true;
    const autoRes = Kavya.analyzeKavya(normalizedText);
    if (!autoRes.valid) {
      return {
        valid: false,
        errors: [autoRes.error || "Unable to analyze ghazal."],
        warnings: [],
      };
    }
    const ghazalCandidate =
      autoRes.topMeters.find((m) => m.category === "ghazal") || autoRes.topMeters[0];
    meter =
      ghazalCandidate && ghazalCandidate.id !== "muktachhand"
        ? VruttaDB.getMeterById(ghazalCandidate.id)
        : null;
    if (!meter) {
      return {
        valid: false,
        errors: [
          "No consistent ghazal bahar matched (lines look like मुक्तछंद / irregular meter). Specify a target `bahar` and fix line weights with `check_misra`.",
        ],
        warnings: [],
        detectedTopCandidate: ghazalCandidate || null,
      };
    }
  }

  const meterAnalysis = Kavya.analyzeForMeter(normalizedText, meter);
  if (!meterAnalysis.valid) {
    return {
      valid: false,
      errors: [meterAnalysis.error || "Unable to evaluate ghazal against bahar."],
      warnings: [],
    };
  }

  const errors = [];
  const warnings = [];

  // 1. Line count & couplet (sher) structure
  const isEvenLines = lines.length >= 2 && lines.length % 2 === 0;
  if (lines.length < 2) {
    errors.push("A ghazal needs at least 2 lines (one Matla sher).");
  } else if (!isEvenLines) {
    errors.push(
      `A ghazal must have an even number of lines (2 lines per sher); found ${lines.length} lines.`
    );
  }

  // 2. Radif & Matla check
  const line0Words = tokenizePhraseWords(lines[0]);
  const line1Words = lines.length >= 2 ? tokenizePhraseWords(lines[1]) : [];
  let radifWords = [];
  if (typeof radif === "string") {
    radifWords = tokenizePhraseWords(radif);
  } else if (lines.length >= 2) {
    radifWords = inferRadifFromMatla(line0Words, line1Words);
  }

  const isGhairMuraddaf = radifWords.length === 0;
  const detectedRadif = radifWords.join(" ");

  const rhymingIndices = [0];
  if (lines.length >= 2) rhymingIndices.push(1);
  for (let i = 3; i < lines.length; i += 2) {
    rhymingIndices.push(i);
  }

  const qafiyaResults = [];
  const seenQafiyas = new Map();
  let anchorQafiya = null;

  for (const idx of rhymingIndices) {
    const lineNum = idx + 1;
    const match = matchLineRadifAndQafiya(lines[idx], radifWords);

    if (!match.radifMatched) {
      errors.push(
        `Line ${lineNum}: Missing expected radif "${detectedRadif}" at the end of the line.`
      );
      qafiyaResults.push({
        lineNumber: lineNum,
        qafiya: null,
        radifMatched: false,
        rhymeOk: false,
        rhymeQuality: "missing_radif",
        duplicateOfLine: null,
      });
      continue;
    }

    const qWord = match.qafiya;
    if (!qWord) {
      errors.push(`Line ${lineNum}: No qafiya word precedes the radif.`);
      qafiyaResults.push({
        lineNumber: lineNum,
        qafiya: null,
        radifMatched: true,
        rhymeOk: false,
        rhymeQuality: "missing_qafiya",
        duplicateOfLine: null,
      });
      continue;
    }

    let duplicateOfLine = null;
    if (seenQafiyas.has(qWord)) {
      duplicateOfLine = seenQafiyas.get(qWord);
      warnings.push(
        `Line ${lineNum}: Qafiya word "${qWord}" repeats line ${duplicateOfLine}. Each sher should introduce a distinct qafiya word.`
      );
    } else {
      seenQafiyas.set(qWord, lineNum);
    }

    let rhymeOk = true;
    let rhymeQuality = "anchor";
    let sharedSuffix = "";

    if (anchorQafiya === null) {
      anchorQafiya = qWord;
    } else {
      const cmp = compareQafiyaWords(anchorQafiya, qWord);
      rhymeOk = cmp.rhyming;
      rhymeQuality = cmp.quality;
      sharedSuffix = cmp.sharedDescription;

      if (!cmp.rhyming) {
        errors.push(
          `Line ${lineNum}: Qafiya "${qWord}" does not rhyme with Matla qafiya "${anchorQafiya}".`
        );
      } else if (cmp.quality === "weak_vowel_only") {
        warnings.push(
          `Line ${lineNum}: Weak vowel-only rhyme between "${anchorQafiya}" and "${qWord}" (shares only "${cmp.sharedDescription}").`
        );
      }
    }

    qafiyaResults.push({
      lineNumber: lineNum,
      qafiya: qWord,
      radifMatched: true,
      rhymeOk,
      rhymeQuality,
      sharedSuffix,
      duplicateOfLine,
    });
  }

  const matlaValid =
    lines.length >= 2 &&
    qafiyaResults.length >= 2 &&
    qafiyaResults[0].radifMatched &&
    qafiyaResults[1].radifMatched &&
    qafiyaResults[0].rhymeOk &&
    qafiyaResults[1].rhymeOk &&
    !qafiyaResults[1].duplicateOfLine;

  if (lines.length >= 2 && qafiyaResults[1] && qafiyaResults[1].duplicateOfLine === 1) {
    errors.push(
      `Matla (lines 1 and 2) uses the exact same qafiya word "${qafiyaResults[1].qafiya}" in both lines.`
    );
  }

  // 3. Odd lines after Matla (lines 3, 5, 7...) should NOT accidentally end with radif/qafiya
  const oddLineWarnings = [];
  for (let i = 2; i < lines.length; i += 2) {
    const lineNum = i + 1;
    if (!isGhairMuraddaf) {
      const oddCheck = matchLineRadifAndQafiya(lines[i], radifWords);
      if (oddCheck.radifMatched) {
        const msg = `Line ${lineNum} (Ula misra of sher ${Math.floor(i / 2) + 1}) ends with the radif "${detectedRadif}". Odd lines after the Matla should NOT carry the radif/qafiya.`;
        oddLineWarnings.push({ lineNumber: lineNum, reason: msg });
        warnings.push(msg);
      }
    } else if (anchorQafiya) {
      const oddWords = tokenizePhraseWords(lines[i]);
      const lastOdd = oddWords[oddWords.length - 1];
      if (lastOdd) {
        const cmp = compareQafiyaWords(anchorQafiya, lastOdd);
        if (cmp.rhyming && cmp.quality !== "weak_vowel_only") {
          const msg = `Line ${lineNum} (Ula misra of sher ${Math.floor(i / 2) + 1}) rhymes with the qafiya ("${lastOdd}"). Odd lines after the Matla are normally unrhymed.`;
          oddLineWarnings.push({ lineNumber: lineNum, reason: msg });
          warnings.push(msg);
        }
      }
    }
  }

  // 4. Maqta / Takhallus check (if provided)
  let maqtaCheck = null;
  if (typeof takhallus === "string" && takhallus.trim()) {
    const cleanTakhallus = Prosody.normalizeWord(takhallus);
    const startIdx = Math.max(0, lines.length - 2);
    let foundInLine = null;
    for (let i = startIdx; i < lines.length; i += 1) {
      const words = tokenizePhraseWords(lines[i]);
      if (words.some((w) => w === cleanTakhallus || w.startsWith(cleanTakhallus))) {
        foundInLine = i + 1;
        break;
      }
    }
    maqtaCheck = {
      takhallus: cleanTakhallus,
      foundInMaqta: foundInLine !== null,
      foundInLine,
    };
    if (foundInLine === null) {
      warnings.push(
        `Takhallus "${cleanTakhallus}" was not found in the final sher (Maqta, lines ${startIdx + 1}-${lines.length}).`
      );
    }
  }

  // 5. Meter / Bahar / Yati audit per line
  let exactLines = 0;
  let matchedLines = 0;
  const lineResults = meterAnalysis.lines.map((lineDiag, idx) => {
    const lineNum = idx + 1;
    const sherNum = Math.floor(idx / 2) + 1;
    const misraType =
      idx === 0
        ? "matla_1"
        : idx === 1
        ? "matla_2"
        : idx % 2 === 0
        ? "ula"
        : "sani";

    const slotDiffs = buildSlotDiffs(lineDiag);
    const nonAntyaDiffs = slotDiffs.filter((d) => !d.relaxedAntya);
    const hasAntyaRelaxation = slotDiffs.some((d) => d.relaxedAntya);
    const yatiBreaks = (lineDiag.yatiChecks || []).filter((y) => !y.respected);

    const isExact =
      nonAntyaDiffs.length === 0 &&
      !hasAntyaRelaxation &&
      yatiBreaks.length === 0 &&
      lineDiag.lineMismatchReasons.length === 0;
    const isMatched =
      nonAntyaDiffs.length === 0 &&
      yatiBreaks.length === 0 &&
      lineDiag.lineMismatchReasons.length === 0 &&
      (!strict_antya || !hasAntyaRelaxation);

    if (isExact) exactLines += 1;
    if (isMatched) matchedLines += 1;

    if (!isMatched) {
      const summaryReasons = [
        ...lineDiag.lineMismatchReasons,
        ...yatiBreaks.map((y) => `Yati break at ${y.position}: ${y.explanation}`),
      ];
      if (strict_antya && hasAntyaRelaxation) {
        summaryReasons.push("Last akshara uses paadanta liberty (strict_antya=true).");
      }
      errors.push(`Line ${lineNum} (Sher ${sherNum}, ${misraType}): ${summaryReasons.join(" ")}`);
    } else if (hasAntyaRelaxation) {
      warnings.push(
        `Line ${lineNum}: Last akshara uses paadanta Laghu/Guru liberty (पादान्त सवलत).`
      );
    }

    return {
      lineNumber: lineNum,
      sherNumber: sherNum,
      misraType,
      text: lineDiag.rawText,
      matched: isMatched,
      exactMatch: isExact,
      matchPercent: lineDiag.matchPercent,
      statusLabel: lineDiag.statusLabel,
      expectedPatternLg: lineDiag.expectedLabel,
      actualPatternLg: weightsToLg(lineDiag.weights, " "),
      aksharaCount: lineDiag.totalAksharas,
      matraCount: lineDiag.totalMatras,
      slotDiffs,
      yatiBreaks,
      aghataNotes: lineDiag.aghataNotes,
    };
  });

  const nextSteps = [];
  if (errors.length === 0 && warnings.length === 0) {
    nextSteps.push("All lines match the bahar, yati, matla, qafiya, and radif rules cleanly.");
  } else {
    if (lineResults.some((l) => !l.matched)) {
      nextSteps.push(
        "Fix every failing line by checking replacement words with `analyze_word_prosody` and verifying each revised line with `check_misra`."
      );
    }
    if (qafiyaResults.some((q) => !q.radifMatched || !q.rhymeOk || q.duplicateOfLine)) {
      nextSteps.push(
        "Fix missing radifs or mismatched/duplicate qafiyas, and confirm with `check_qafiya_radif`."
      );
    }
    nextSteps.push("Re-run `validate_ghazal` after edits until `valid: true` with zero errors.");
  }

  return {
    valid: errors.length === 0,
    bahar: {
      id: meter.id,
      name: meter.name,
      ganaInfo: meter.ganaInfo || "",
      autoDetected,
    },
    structureAudit: {
      lineCount: lines.length,
      sherCount: Math.floor(lines.length / 2),
      isEvenLines,
      matlaValid,
      detectedRadif,
      isGhairMuraddaf,
      anchorQafiya,
      qafiyas: qafiyaResults,
      oddLineWarnings,
      maqtaCheck,
    },
    meterAudit: {
      matchedLines,
      exactLines,
      totalLines: lines.length,
      avgMatchPercent: meterAnalysis.meter.avgMatch,
      lineResults,
    },
    errors,
    warnings,
    nextSteps,
  };
}

module.exports = {
  POPULAR_BAHAR_IDS,
  parseCustomPattern,
  resolveBahar,
  listBahars,
  getBaharGuide,
  analyzeWords,
  compareQafiyaWords,
  checkQafiyaRadif,
  checkMisra,
  validateGhazal,
};
