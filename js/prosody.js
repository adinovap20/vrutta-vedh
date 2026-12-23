((rootFactory) => {
  const api = rootFactory();
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  if (typeof window !== "undefined") {
    window.VruttaProsody = api;
  }
})(() => {
  "use strict";

  const HALANT = "\u094D";
  const NUKTA = "\u093C";
  const ZWJ = "\u200D";
  const ZWNJ = "\u200C";

  const ANUSVARA = "\u0902";
  const VISARGA = "\u0903";
  const CHANDRABINDU = "\u0901";

  const ENDING_MARKS = new Set([ANUSVARA, VISARGA, CHANDRABINDU]);

  const HRASVA_SIGNS = new Set([
    "\u093F", // ि
    "\u0941", // ु
    "\u0943", // ृ
    "\u0962", // ॢ
  ]);

  const DEERGHA_SIGNS = new Set([
    "\u093E", // ा
    "\u0940", // ी
    "\u0942", // ू
    "\u0944", // ॄ
    "\u0945", // ॅ
    "\u0946", // ॆ
    "\u0947", // े
    "\u0948", // ै
    "\u0949", // ॉ
    "\u094A", // ॊ
    "\u094B", // ो
    "\u094C", // ौ
    "\u0963", // ॣ
  ]);

  const HRASVA_VOWELS = new Set([
    "अ",
    "इ",
    "उ",
    "ऋ",
    "ऌ",
  ]);

  const DEERGHA_VOWELS = new Set([
    "आ",
    "ई",
    "ऊ",
    "ॠ",
    "ॡ",
    "ए",
    "ऐ",
    "ओ",
    "औ",
    "ॲ",
    "ऍ",
    "ऑ",
    "ऎ",
    "ऒ",
  ]);

  const SOFT_ASPIRATE_ONSETS = new Set(["म", "न", "ल", "व", "ऱ", "र"]);

  const PUNCTUATION_RE = /[।॥|.,;:!?'"“”‘’()[\]{}\-—–/\\@#$%^&*_+=~`<>]+/g;
  const DEVANAGARI_LETTER_RE = /[\u0900-\u097F]/;

  function isConsonant(ch) {
    if (!ch) return false;
    const code = ch.codePointAt(0);
    return (
      (code >= 0x0915 && code <= 0x0939) ||
      (code >= 0x0958 && code <= 0x095F) ||
      (code >= 0x0978 && code <= 0x097F)
    );
  }

  function isVowelSign(ch) {
    return HRASVA_SIGNS.has(ch) || DEERGHA_SIGNS.has(ch);
  }

  function isJoiner(ch) {
    return ch === ZWJ || ch === ZWNJ;
  }

  /**
   * Normalizes input and extracts the first non-empty word token.
   */
  function normalizeWord(rawInput) {
    if (typeof rawInput !== "string") return "";
    const nfc = rawInput.normalize("NFC").trim();
    if (!nfc) return "";

    const firstToken = nfc.split(/\s+/)[0] || "";
    const cleaned = firstToken.replace(PUNCTUATION_RE, "");
    return cleaned;
  }

  /**
   * Segments a normalized Devanagari word into orthographic aksharas
   * with metadata needed for prosodic weight & āghāta analysis.
   */
  function segmentAksharas(word) {
    const chars = Array.from(word);
    const aksharas = [];
    let i = 0;

    while (i < chars.length) {
      const startChar = chars[i];

      if (!DEVANAGARI_LETTER_RE.test(startChar)) {
        i += 1;
        continue;
      }

      let text = startChar;
      i += 1;

      if (i < chars.length && chars[i] === NUKTA) {
        text += chars[i];
        i += 1;
      }

      let hasConjunct = false;
      let conjunctConsonants = [startChar];
      let endsWithHalant = false;

      // Consume consonant conjuncts: C + ् + (ZWJ/ZWNJ?) + C
      while (i < chars.length && chars[i] === HALANT) {
        let lookahead = i + 1;
        if (lookahead < chars.length && isJoiner(chars[lookahead])) {
          lookahead += 1;
        }

        if (lookahead < chars.length && isConsonant(chars[lookahead])) {
          while (i <= lookahead) {
            text += chars[i];
            i += 1;
          }
          conjunctConsonants.push(chars[lookahead]);
          hasConjunct = true;

          if (i < chars.length && chars[i] === NUKTA) {
            text += chars[i];
            i += 1;
          }
        } else {
          // Trailing halant (e.g. सम्यक्)
          text += chars[i];
          i += 1;
          endsWithHalant = true;
          break;
        }
      }

      // Attach trailing vowel signs and anusvara/visarga/chandrabindu
      while (
        i < chars.length &&
        (isVowelSign(chars[i]) || ENDING_MARKS.has(chars[i]) || chars[i] === NUKTA)
      ) {
        text += chars[i];
        i += 1;
      }

      // Attach word-final halant consonant (e.g. भगवान् -> भा ग वान्)
      if (i + 1 < chars.length && isConsonant(chars[i]) && chars[i + 1] === HALANT) {
        let afterHalant = i + 2;
        if (afterHalant < chars.length && isJoiner(chars[afterHalant])) {
          afterHalant += 1;
        }
        if (afterHalant >= chars.length || !isConsonant(chars[afterHalant])) {
          text += chars[i] + chars[i + 1];
          i += 2;
          endsWithHalant = true;
        }
      }

      let conjunctType = null;
      if (hasConjunct) {
        const lastC = conjunctConsonants[conjunctConsonants.length - 1];
        const prevC = conjunctConsonants[conjunctConsonants.length - 2];
        if (lastC === "ह" && SOFT_ASPIRATE_ONSETS.has(prevC)) {
          conjunctType = "soft-aspirate";
        } else {
          conjunctType = "cluster";
        }
      }

      aksharas.push({
        text,
        hasConjunct,
        conjunctType,
        endsWithHalant,
      });
    }

    return aksharas;
  }

  /**
   * Splits the leading half-consonant (C + ्) from a conjunct akshara.
   */
  function splitConjunctHead(aksharaText) {
    const chars = Array.from(aksharaText);
    let idx = 1;
    if (idx < chars.length && chars[idx] === NUKTA) {
      idx += 1;
    }
    if (idx >= chars.length || chars[idx] !== HALANT) {
      return null;
    }
    const head = chars.slice(0, idx + 1).join("");
    let tailStart = idx + 1;
    if (tailStart < chars.length && isJoiner(chars[tailStart])) {
      tailStart += 1;
    }
    const tail = chars.slice(tailStart).join("");
    if (!tail) return null;
    return { head, tail };
  }

  /**
   * Computes intrinsic (non-āghāta) weight of an akshara: 1 (Laghu) or 2 (Guru).
   */
  function getIntrinsicWeight(aksharaObj) {
    const chars = Array.from(aksharaObj.text);

    if (aksharaObj.endsWithHalant) {
      return { weight: 2, reason: "हलंत शेवट" };
    }

    for (const ch of chars) {
      if (ch === ANUSVARA) {
        return { weight: 2, reason: "अनुस्वार" };
      }
      if (ch === VISARGA) {
        return { weight: 2, reason: "विसर्ग" };
      }
    }

    for (const ch of chars) {
      if (DEERGHA_SIGNS.has(ch)) {
        return { weight: 2, reason: "दीर्घ स्वरचिन्ह" };
      }
      if (DEERGHA_VOWELS.has(ch)) {
        return { weight: 2, reason: "दीर्घ स्वर" };
      }
    }

    if (chars.length === 1 && HRASVA_VOWELS.has(chars[0])) {
      return { weight: 1, reason: "ह्रस्व स्वर" };
    }

    return { weight: 1, reason: "ह्रस्व / अकारान्त" };
  }

  /**
   * Analyzes a single Marathi word into aksharas and ranked Laghu-Guru candidates.
   */
  function analyzeWord(rawInput) {
    const word = normalizeWord(rawInput);
    if (!word) {
      return {
        valid: false,
        word: "",
        error: "कृपया विश्लेषणासाठी एक मराठी शब्द लिहा.",
        aksharas: [],
        candidates: [],
      };
    }

    const aksharaObjs = segmentAksharas(word);
    if (aksharaObjs.length === 0) {
      return {
        valid: false,
        word,
        error: "दिलेल्या शब्दात देवनागरी अक्षरे आढळली नाहीत.",
        aksharas: [],
        candidates: [],
      };
    }

    const intrinsics = aksharaObjs.map(getIntrinsicWeight);

    // Identify positions where a short (Laghu) akshara precedes a conjunct (jodakshara)
    const ambiguousSites = [];
    for (let i = 0; i < aksharaObjs.length - 1; i += 1) {
      const next = aksharaObjs[i + 1];
      if (intrinsics[i].weight === 1 && next.hasConjunct) {
        const isSoft = next.conjunctType === "soft-aspirate";
        ambiguousSites.push({
          index: i,
          akshara: aksharaObjs[i].text,
          nextAkshara: next.text,
          isSoft,
        });
      }
    }

    // Cap combinatorial expansion if a synthetic word has many conjuncts
    const activeSites = ambiguousSites.slice(0, 4);
    const totalCombos = 1 << activeSites.length;
    const rawCandidates = [];

    for (let mask = 0; mask < totalCombos; mask += 1) {
      const weights = intrinsics.map((item) => item.weight);
      const candAksharas = aksharaObjs.map((a) => a.text);
      const aghataAt = new Set();
      let score = 1.0;
      const notes = [];

      for (let bit = 0; bit < activeSites.length; bit += 1) {
        const site = activeSites[bit];
        const applyAghata = (mask & (1 << bit)) !== 0;

        if (applyAghata) {
          weights[site.index] = 2;
          aghataAt.add(site.index);
          if (site.isSoft) {
            score *= 0.25;
            notes.push(`‘${site.nextAkshara}’ मुळे ‘${site.akshara}’ वर आघात (दुर्मिळ)`);
          } else {
            score *= 0.85;
            notes.push(`‘${site.nextAkshara}’ जोडाक्षराचा ‘${site.akshara}’ वर आघात`);
          }
        } else {
          if (site.isSoft) {
            score *= 0.9;
            notes.push(`‘${site.nextAkshara}’ मृदू जोडाक्षराचा ‘${site.akshara}’ वर आघात नाही`);
          } else {
            score *= 0.35;
            notes.push(`‘${site.nextAkshara}’ जोडाक्षराचा ‘${site.akshara}’ वर आघात नाही`);
          }
        }
      }

      // Build easy-to-understand per-akshara weight reasons before splitting conjuncts
      const reasons = aksharaObjs.map((akObj, i) => {
        const w = weights[i];
        const next = i < aksharaObjs.length - 1 ? aksharaObjs[i + 1] : null;
        if (aghataAt.has(i) && next) {
          return `पुढील ‘${next.text}’ जोडाक्षराचा आघात पडून उच्चार लांबतो, म्हणून गुरू (गा = २ मात्रा).`;
        }
        if (next && next.hasConjunct && intrinsics[i].weight === 1 && !aghataAt.has(i)) {
          const softNote =
            next.conjunctType === "soft-aspirate"
              ? `पुढील ‘${next.text}’ हे मृदू जोडाक्षर असल्याने`
              : `पुढील ‘${next.text}’ जोडाक्षराचा आघात न मानल्यामुळे`;
          return `${intrinsics[i].reason} आहे व ${softNote} लघू (ल = १ मात्रा).`;
        }
        if (next && next.hasConjunct && intrinsics[i].weight === 2 && next.conjunctType !== "soft-aspirate") {
          return `${intrinsics[i].reason} व पुढील जोडाक्षरामुळे गुरू (गा = २ मात्रा).`;
        }
        return `${intrinsics[i].reason} असल्यामुळे ${w === 2 ? "गुरू (गा = २ मात्रा)" : "लघू (ल = १ मात्रा)"}.`;
      });

      // Apply prosodic conjunct splitting (like matra) where syllable closes on preceding akshara
      for (let i = 0; i < aksharaObjs.length - 1; i += 1) {
        const next = aksharaObjs[i + 1];
        if (!next.hasConjunct) continue;
        const shouldSplit =
          aghataAt.has(i) ||
          (intrinsics[i].weight === 2 && next.conjunctType !== "soft-aspirate");
        if (shouldSplit) {
          const split = splitConjunctHead(candAksharas[i + 1]);
          if (split) {
            candAksharas[i] += split.head;
            candAksharas[i + 1] = split.tail;
          }
        }
      }

      const patternLg = weights.map((w) => (w === 2 ? "गा" : "ल")).join(" ");
      const patternNums = weights.join(" ");
      const matraCount = weights.reduce((sum, w) => sum + w, 0);

      rawCandidates.push({
        aksharas: candAksharas,
        weights,
        reasons,
        patternLg,
        patternNums,
        matraCount,
        score,
        notes,
      });
    }

    rawCandidates.sort((a, b) => b.score - a.score);

    // Deduplicate identical weight patterns if any
    const seen = new Set();
    const candidates = [];
    for (const cand of rawCandidates) {
      const key = cand.weights.join(",");
      if (seen.has(key)) continue;
      seen.add(key);

      const rank = candidates.length + 1;
      let label = "पर्यायी";
      if (rawCandidates.length === 1) {
        label = "निश्चित";
      } else if (rank === 1) {
        label = "मुख्य";
      }

      candidates.push({
        rank,
        label,
        aksharas: cand.aksharas,
        weights: cand.weights,
        reasons: cand.reasons,
        patternLg: cand.patternLg,
        patternNums: cand.patternNums,
        matraCount: cand.matraCount,
        note:
          cand.notes.length > 0
            ? cand.notes.join(" · ")
            : "जोडाक्षराचा आघात नसल्याने स्पष्ट लघु–गुरु क्रम.",
      });
    }

    return {
      valid: true,
      word,
      aksharas: aksharaObjs.map((a, idx) => ({
        text: a.text,
        hasConjunct: a.hasConjunct,
        intrinsicWeight: intrinsics[idx].weight,
        intrinsicReason: intrinsics[idx].reason,
      })),
      ambiguousCount: activeSites.length,
      candidates,
    };
  }

  return {
    normalizeWord,
    segmentAksharas,
    splitConjunctHead,
    getIntrinsicWeight,
    analyzeWord,
  };
});
