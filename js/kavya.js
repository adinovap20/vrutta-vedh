((rootFactory) => {
  const prosody =
    typeof module !== "undefined" && module.exports
      ? require("./prosody.js")
      : window.VruttaProsody;
  const vruttaDb =
    typeof module !== "undefined" && module.exports
      ? require("./vrutta-db.js")
      : window.VruttaDB;

  const api = rootFactory(prosody, vruttaDb);
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  if (typeof window !== "undefined") {
    window.VruttaKavya = api;
  }
})((Prosody, VruttaDB) => {
  "use strict";

  const DEVANAGARI_RE = /[\u0900-\u097F]/;
  const BREAK_PUNCT_RE = /[।॥|,;:!?—–\-()[\]{}"'“”‘’]/;
  const MAX_EXACT_SITES = 6;
  const BEAM_WIDTH = 64;

  /**
   * Tokenizes a line into Devanagari words while tracking whether
   * punctuation separates adjacent words (which blocks cross-word āghāta).
   */
  function tokenizeLine(rawLine) {
    const chunks = rawLine.trim().split(/\s+/).filter(Boolean);
    const words = [];

    for (let i = 0; i < chunks.length; i += 1) {
      const raw = chunks[i];
      const normalized = Prosody.normalizeWord(raw);
      if (!normalized || !DEVANAGARI_RE.test(normalized)) continue;

      const hadTrailingPunct = BREAK_PUNCT_RE.test(raw.slice(-1));
      const hadLeadingPunct = BREAK_PUNCT_RE.test(raw[0]);

      if (words.length > 0 && hadLeadingPunct) {
        words[words.length - 1].breakAfter = true;
      }

      words.push({
        raw,
        word: normalized,
        breakAfter: hadTrailingPunct,
      });
    }

    return words;
  }

  /**
   * Extracts a simple rhyme key from the end of a line's last word.
   */
  function getLineRhymeKey(words) {
    if (!words || words.length === 0) return "";
    const lastWord = words[words.length - 1].word;
    const aksharas = Prosody.segmentAksharas(lastWord);
    if (aksharas.length === 0) return "";
    const tail = aksharas.slice(-2).map((a) => a.text).join("");
    return tail;
  }

  function linesRhyme(keyA, keyB) {
    if (!keyA || !keyB) return false;
    if (keyA === keyB) return true;
    const aChars = Array.from(keyA);
    const bChars = Array.from(keyB);
    const minLen = Math.min(aChars.length, bChars.length);
    if (minLen < 2) return false;
    return (
      aChars.slice(-2).join("") === bChars.slice(-2).join("")
    );
  }

  /**
   * Computes structural cues across the full kavya (couplets, matla, abhang/ovi rhyme).
   */
  function extractStructure(tokenizedLines) {
    const n = tokenizedLines.length;
    const rhymeKeys = tokenizedLines.map((l) => getLineRhymeKey(l.words));
    const isEvenLines = n >= 2 && n % 2 === 0;
    const hasMatla = n >= 2 && linesRhyme(rhymeKeys[0], rhymeKeys[1]);

    let ghazalEvenRhymes = 0;
    let ghazalEvenTotal = 0;
    if (n >= 4) {
      const targetKey = rhymeKeys[1] || rhymeKeys[0];
      for (let i = 3; i < n; i += 2) {
        ghazalEvenTotal += 1;
        if (linesRhyme(rhymeKeys[i], targetKey)) {
          ghazalEvenRhymes += 1;
        }
      }
    }
    const ghazalRhymeRatio =
      ghazalEvenTotal > 0 ? ghazalEvenRhymes / ghazalEvenTotal : hasMatla ? 0.7 : 0;

    let abhangMatches = 0;
    let abhangStanzas = 0;
    if (n >= 4 && n % 4 === 0) {
      for (let i = 0; i < n; i += 4) {
        abhangStanzas += 1;
        if (linesRhyme(rhymeKeys[i + 1], rhymeKeys[i + 2])) {
          abhangMatches += 1;
        }
      }
    }

    let oviMatches = 0;
    if (n >= 4 && n % 4 === 0) {
      for (let i = 0; i < n; i += 4) {
        if (
          linesRhyme(rhymeKeys[i], rhymeKeys[i + 1]) &&
          linesRhyme(rhymeKeys[i + 1], rhymeKeys[i + 2])
        ) {
          oviMatches += 1;
        }
      }
    }

    return {
      lineCount: n,
      isEvenLines,
      hasMatla,
      ghazalRhymeRatio,
      abhangRhymeRatio: abhangStanzas > 0 ? abhangMatches / abhangStanzas : 0,
      oviRhymeRatio: abhangStanzas > 0 ? oviMatches / abhangStanzas : 0,
    };
  }

  /**
   * Builds per-line candidate scans with bounded beam search.
   */
  function buildLineScans(lineIdx, words, wordCache, overrides) {
    const wordAnalyses = words.map((w) => {
      if (!wordCache.has(w.word)) {
        wordCache.set(w.word, Prosody.analyzeWord(w.word));
      }
      return wordCache.get(w.word);
    });

    // Identify potential cross-word āghāta junctions
    const junctions = [];
    for (let w = 0; w < words.length - 1; w += 1) {
      if (words[w].breakAfter) continue;
      const leftAnal = wordAnalyses[w];
      const rightAnal = wordAnalyses[w + 1];
      if (!leftAnal.valid || !rightAnal.valid) continue;

      const leftLastAk = leftAnal.aksharas[leftAnal.aksharas.length - 1];
      const rightSegs = Prosody.segmentAksharas(words[w + 1].word);
      const rightFirstSeg = rightSegs[0];

      if (
        leftLastAk &&
        leftLastAk.intrinsicWeight === 1 &&
        rightFirstSeg &&
        rightFirstSeg.hasConjunct &&
        rightFirstSeg.conjunctType !== "soft-aspirate"
      ) {
        const siteId = `L${lineIdx}:J${w}`;
        junctions.push({
          siteId,
          leftWordIdx: w,
          rightWordIdx: w + 1,
          leftWord: words[w].word,
          rightWord: words[w + 1].word,
        });
      }
    }

    const junctionByLeftIdx = new Map(junctions.map((j) => [j.leftWordIdx, j]));

    // Start beam with empty prefix
    let beam = [
      {
        aksharas: [],
        weights: [],
        wordEndAksharas: new Set(),
        wordEndMatras: new Set(),
        priorProb: 1.0,
        chosenWords: [],
        chosenJunctions: [],
        aghataNotes: [],
      },
    ];

    let unlockedAmbiguities = 0;
    for (let w = 0; w < words.length; w += 1) {
      const anal = wordAnalyses[w];
      if (anal.candidates.length > 1 && overrides[`L${lineIdx}:W${w}`] === undefined) {
        unlockedAmbiguities += 1;
      }
      if (junctionByLeftIdx.has(w) && overrides[`L${lineIdx}:J${w}`] === undefined) {
        unlockedAmbiguities += 1;
      }
    }
    const maxBeam = unlockedAmbiguities <= MAX_EXACT_SITES ? 128 : BEAM_WIDTH;

    for (let w = 0; w < words.length; w += 1) {
      const anal = wordAnalyses[w];
      const wordSiteId = `L${lineIdx}:W${w}`;
      const isWordAmbiguous = anal.candidates.length > 1;
      const wordOverride = overrides[wordSiteId];

      let candIndices = anal.candidates.map((_, idx) => idx);
      if (
        wordOverride !== undefined &&
        Number.isInteger(wordOverride) &&
        wordOverride >= 0 &&
        wordOverride < anal.candidates.length
      ) {
        candIndices = [wordOverride];
      }

      const junc = junctionByLeftIdx.get(w);
      let juncOptions = [false];
      if (junc) {
        const jOverride = overrides[junc.siteId];
        if (typeof jOverride === "boolean") {
          juncOptions = [jOverride];
        } else {
          juncOptions = [false, true];
        }
      }

      const nextBeam = [];
      for (const state of beam) {
        for (const cIdx of candIndices) {
          const cand = anal.candidates[cIdx];
          // Prior probability decays smoothly by candidate rank
          const candPrior = cIdx === 0 ? 0.92 : Math.max(0.25, 0.55 - cIdx * 0.12);

          for (const applyJunc of juncOptions) {
            const wAksharas = cand.aksharas.slice();
            const wWeights = cand.weights.slice();
            let jPrior = 1.0;
            const notes = state.aghataNotes.slice();

            if (cIdx > 0) {
              notes.push(`‘${words[w].word}’ मध्ये वैकल्पिक आघात (${cand.patternLg})`);
            }

            // Apply cross-word āghāta if last akshara is currently Laghu (1)
            let juncApplied = false;
            let pendingRightTrim = null;
            if (junc && applyJunc && wWeights[wWeights.length - 1] === 1) {
              const split = Prosody.splitConjunctHead(words[w + 1].word);
              if (split) {
                wWeights[wWeights.length - 1] = 2;
                wAksharas[wAksharas.length - 1] += split.head;
                pendingRightTrim = split.head.length;
                jPrior = 0.25;
                juncApplied = true;
                notes.push(
                  `‘${junc.leftWord}’ + ‘${junc.rightWord}’ पदान्त आघात मानला`
                );
              }
            } else if (junc && !applyJunc) {
              jPrior = 0.95;
            }

            // If previous word applied cross-word āghāta onto this word's first akshara
            const prevApplied = state.pendingRightTrim;
            if (prevApplied) {
              const split = Prosody.splitConjunctHead(wAksharas[0]);
              if (split) {
                wAksharas[0] = split.tail;
              }
            }

            const newAksharas = state.aksharas.concat(wAksharas);
            const newWeights = state.weights.concat(wWeights);

            const newEndAk = new Set(state.wordEndAksharas);
            newEndAk.add(newAksharas.length);

            const matraSum = newWeights.reduce((s, x) => s + x, 0);
            const newEndMatra = new Set(state.wordEndMatras);
            newEndMatra.add(matraSum);

            const newChosenWords = state.chosenWords.concat([
              {
                word: words[w].word,
                siteId: wordSiteId,
                isAmbiguous: isWordAmbiguous,
                chosenCandIdx: cIdx,
                candidateCount: anal.candidates.length,
                aksharas: wAksharas,
                weights: wWeights,
                candidates: anal.candidates.map((c) => ({
                  patternLg: c.patternLg,
                  weights: c.weights,
                  aksharas: c.aksharas,
                })),
              },
            ]);

            const newChosenJuncs = junc
              ? state.chosenJunctions.concat([
                  {
                    siteId: junc.siteId,
                    leftWordIdx: w,
                    leftWord: junc.leftWord,
                    rightWord: junc.rightWord,
                    applied: juncApplied,
                  },
                ])
              : state.chosenJunctions;

            nextBeam.push({
              aksharas: newAksharas,
              weights: newWeights,
              wordEndAksharas: newEndAk,
              wordEndMatras: newEndMatra,
              priorProb: state.priorProb * candPrior * jPrior,
              chosenWords: newChosenWords,
              chosenJunctions: newChosenJuncs,
              aghataNotes: notes,
              pendingRightTrim,
            });
          }
        }
      }

      nextBeam.sort((a, b) => b.priorProb - a.priorProb);
      beam = nextBeam.slice(0, maxBeam);
    }

    // Precompute matra prefix sums & totals on final line scans
    return beam.map((scan) => {
      const matraPrefixSums = new Set();
      let running = 0;
      for (let i = 0; i < scan.weights.length; i += 1) {
        running += scan.weights[i];
        matraPrefixSums.add(running);
      }
      return {
        aksharas: scan.aksharas,
        weights: scan.weights,
        totalAksharas: scan.weights.length,
        totalMatras: running,
        wordEndAksharas: scan.wordEndAksharas,
        wordEndMatras: scan.wordEndMatras,
        matraPrefixSums,
        priorProb: scan.priorProb,
        chosenWords: scan.chosenWords,
        chosenJunctions: scan.chosenJunctions,
        aghataNotes: scan.aghataNotes,
      };
    });
  }

  /**
   * Scores a single line scan against a pattern-based meter.
   */
  function scorePatternLine(meter, scan) {
    let bestPatternScore = 0;
    const n = scan.weights.length;

    for (const target of meter.compiledPatterns) {
      const m = target.length;
      if (n === m) {
        let mismatches = 0;
        let onlyAntyaDiff = true;
        for (let i = 0; i < n; i += 1) {
          if (scan.weights[i] !== target[i]) {
            mismatches += 1;
            if (i !== n - 1) onlyAntyaDiff = false;
          }
        }

        let s = 1.0;
        if (mismatches === 0) {
          s = 1.0;
        } else if (mismatches === 1 && onlyAntyaDiff && meter.allowAntyaGuru) {
          s = 0.94;
        } else {
          s = Math.max(0, 1.0 - mismatches * (1.15 / m));
        }

        if (s > bestPatternScore) bestPatternScore = s;
      } else {
        const lenDiff = Math.abs(n - m);
        const minLen = Math.min(n, m);
        let matches = 0;
        for (let i = 0; i < minLen; i += 1) {
          if (scan.weights[i] === target[i]) matches += 1;
        }
        const s = Math.max(0, (matches / Math.max(n, m)) - lenDiff * 0.14);
        if (s > bestPatternScore) bestPatternScore = s;
      }
    }

    // Yati evaluation
    let yatiRespected = 0;
    let yatiTotal = 0;
    let yatiAdjust = 0;
    if (meter.yati && meter.yati.length > 0) {
      for (const y of meter.yati) {
        if (y < scan.totalAksharas) {
          yatiTotal += 1;
          if (scan.wordEndAksharas.has(y)) {
            yatiRespected += 1;
            yatiAdjust += 0.03;
          } else {
            yatiAdjust -= 0.04;
          }
        }
      }
    }

    const combined = Math.max(0, Math.min(1.05, bestPatternScore + yatiAdjust));
    return {
      matchScore: bestPatternScore,
      combinedScore: combined,
      yatiRespected,
      yatiTotal,
    };
  }

  /**
   * Scores an Anushtup (8-akshara shloka) line.
   */
  function scoreAnushtupLine(scan, lineIdx) {
    const w = scan.weights;
    if (w.length !== 8 && w.length !== 16) {
      const diff = Math.min(Math.abs(w.length - 8), Math.abs(w.length - 16));
      return {
        matchScore: Math.max(0, 0.5 - diff * 0.12),
        combinedScore: Math.max(0, 0.5 - diff * 0.12),
        yatiRespected: 0,
        yatiTotal: 0,
      };
    }

    const checkCharana = (slice, isEven) => {
      let s = 0.65;
      if (slice[4] === 1) s += 0.15; // 5th laghu
      if (slice[5] === 2) s += 0.15; // 6th guru
      if (isEven ? slice[6] === 1 : slice[6] === 2) s += 0.05;
      return s;
    };

    let score = 0;
    let yatiRespected = 0;
    let yatiTotal = 0;
    if (w.length === 8) {
      score = checkCharana(w, lineIdx % 2 === 1);
    } else {
      score = (checkCharana(w.slice(0, 8), false) + checkCharana(w.slice(8, 16), true)) / 2;
      yatiTotal = 1;
      if (scan.wordEndAksharas.has(8)) {
        yatiRespected = 1;
        score += 0.03;
      } else {
        score -= 0.04;
      }
    }

    return {
      matchScore: Math.min(1, score),
      combinedScore: Math.min(1.03, score),
      yatiRespected,
      yatiTotal,
    };
  }

  /**
   * Scores a Matra Vrutta line with avartan & yati alignment.
   */
  function scoreMatraLine(meter, scan, lineIdx) {
    let targetMatras = meter.lineMatras[0];
    let bestDiff = Infinity;

    for (const tm of meter.lineMatras) {
      const d = Math.abs(scan.totalMatras - tm);
      if (d < bestDiff) {
        bestDiff = d;
        targetMatras = tm;
      }
    }

    if (meter.alternatingCharanaMatras) {
      const altTarget = meter.alternatingCharanaMatras[lineIdx % 2];
      const altDiff = Math.abs(scan.totalMatras - altTarget);
      if (altDiff < bestDiff) {
        bestDiff = altDiff;
        targetMatras = altTarget;
      }
    }

    let baseScore = 0;
    if (bestDiff === 0) {
      baseScore = 0.92;
    } else if (bestDiff === 1) {
      baseScore = 0.58;
    } else if (bestDiff === 2) {
      baseScore = 0.32;
    } else {
      baseScore = Math.max(0, 0.25 - (bestDiff - 2) * 0.06);
    }

    // Avartan alignment (check no Guru splits across matra group boundaries)
    let avartanAdjust = 0;
    if (meter.avartan && bestDiff <= 1) {
      let pos = 0;
      let aligned = 0;
      let total = 0;
      for (let g = 0; g < meter.avartan.length - 1; g += 1) {
        pos += meter.avartan[g];
        if (pos < scan.totalMatras) {
          total += 1;
          if (scan.matraPrefixSums.has(pos)) aligned += 1;
        }
      }
      if (total > 0) {
        const ratio = aligned / total;
        avartanAdjust = ratio >= 0.99 ? 0.06 : -0.06 * (1 - ratio);
      }
    }

    // Yati check at matra index
    let yatiRespected = 0;
    let yatiTotal = 0;
    let yatiAdjust = 0;
    if (meter.yati && bestDiff <= 1) {
      for (const y of meter.yati) {
        if (y < scan.totalMatras) {
          yatiTotal += 1;
          if (scan.wordEndMatras.has(y)) {
            yatiRespected += 1;
            yatiAdjust += 0.04;
          } else if (scan.matraPrefixSums.has(y)) {
            yatiAdjust += 0.01;
          } else {
            yatiAdjust -= 0.05;
          }
        }
      }
    }

    const combined = Math.max(0, Math.min(1.02, baseScore + avartanAdjust + yatiAdjust));
    return {
      matchScore: Math.min(1, baseScore + Math.max(0, avartanAdjust)),
      combinedScore: combined,
      yatiRespected,
      yatiTotal,
    };
  }

  /**
   * Scores Abhang / Ovi chhand lines.
   */
  function scoreChhandLine(meter, scan, lineIdx, totalLines) {
    const ak = scan.totalAksharas;
    if (meter.chhandKind === "motha_abhang") {
      const target =
        totalLines >= 4 && totalLines % 4 === 0
          ? meter.charanaAksharas[lineIdx % 4]
          : meter.pairAksharas[lineIdx % 2];
      const diff = Math.abs(ak - target);
      const s = diff === 0 ? 0.9 : diff === 1 ? 0.65 : Math.max(0, 0.35 - diff * 0.1);
      return { matchScore: s, combinedScore: s, yatiRespected: 0, yatiTotal: 0 };
    }

    if (meter.chhandKind === "lahan_abhang") {
      const diff = Math.abs(ak - 8);
      const s = diff === 0 ? 0.9 : diff === 1 ? 0.68 : Math.max(0, 0.35 - diff * 0.1);
      return { matchScore: s, combinedScore: s, yatiRespected: 0, yatiTotal: 0 };
    }

    // Ovi
    const pos = lineIdx % 4;
    let s = 0.2;
    if (pos < 3) {
      s = ak >= 6 && ak <= 9 ? 0.88 : Math.max(0, 0.6 - Math.abs(ak - 7.5) * 0.12);
    } else {
      s = ak >= 3 && ak <= 6 ? 0.88 : Math.max(0, 0.6 - Math.abs(ak - 4.5) * 0.15);
    }
    return { matchScore: s, combinedScore: s, yatiRespected: 0, yatiTotal: 0 };
  }

  /**
   * Evaluates a meter across all lines of the kavya.
   */
  function evaluateMeter(meter, lineScansList, structure) {
    const chosenLineScans = [];
    let sumScore = 0;
    let sumMatch = 0;
    let totalYatiRespected = 0;
    let totalYati = 0;
    let exactLines = 0;
    let aghataResolutions = 0;

    for (let i = 0; i < lineScansList.length; i += 1) {
      const candidates = lineScansList[i];
      let best = null;

      for (const scan of candidates) {
        let res;
        if (meter.matchType === "pattern") {
          res = scorePatternLine(meter, scan);
        } else if (meter.matchType === "anushtup") {
          res = scoreAnushtupLine(scan, i);
        } else if (meter.matchType === "matra") {
          res = scoreMatraLine(meter, scan, i);
        } else {
          res = scoreChhandLine(meter, scan, i, lineScansList.length);
        }

        // Mildly prefer high-prior scans when match scores tie
        const effective = res.combinedScore * (0.9 + 0.1 * Math.min(1, scan.priorProb));
        if (!best || effective > best.effective) {
          best = { scan, res, effective };
        }
      }

      chosenLineScans.push({
        scan: best.scan,
        matchScore: best.res.matchScore,
        yatiRespected: best.res.yatiRespected,
        yatiTotal: best.res.yatiTotal,
      });

      sumScore += best.effective;
      sumMatch += best.res.matchScore;
      totalYatiRespected += best.res.yatiRespected;
      totalYati += best.res.yatiTotal;
      if (best.res.matchScore >= 0.9) exactLines += 1;
      if (best.scan.aghataNotes.length > 0) aghataResolutions += 1;
    }

    const n = lineScansList.length;
    let avgScore = sumScore / n;
    const avgMatch = sumMatch / n;

    // Structural bonuses & specificity
    if (meter.matchType === "pattern" || meter.matchType === "anushtup") {
      avgScore += 0.04; // Specificity bonus over generic matra-only meters
    }

    if (meter.category === "ghazal") {
      if (structure.hasMatla) avgScore += 0.07;
      if (structure.ghazalRhymeRatio >= 0.5) avgScore += 0.05;
      if (!structure.isEvenLines && n > 1) avgScore -= 0.06;
    } else if (meter.category === "aksharaganavrutta") {
      if (!structure.hasMatla && n >= 2) avgScore += 0.03;
    } else if (meter.category === "chhand") {
      if (meter.chhandKind === "ovi") {
        avgScore += structure.oviRhymeRatio >= 0.5 ? 0.06 : -0.15;
      } else if (meter.chhandKind === "motha_abhang") {
        avgScore += structure.abhangRhymeRatio >= 0.5 ? 0.05 : -0.08;
      }
      if (n < 4) avgScore -= 0.12;
    }

    return {
      meter,
      avgScore,
      avgMatch,
      exactLines,
      totalLines: n,
      totalYatiRespected,
      totalYati,
      aghataResolutions,
      chosenLineScans,
    };
  }

  /**
   * Generates Marathi explanation bullets ("इंजिनचे विचारप्रक्रिया") for a candidate meter.
   */
  function buildExplanation(evalRes, structure) {
    const { meter, exactLines, totalLines, avgMatch, totalYatiRespected, totalYati, aghataResolutions } =
      evalRes;
    const reasons = [];

    if (meter.id === "muktachhand") {
      reasons.push(
        `सर्व ${totalLines} ओळींमध्ये कोणत्याही एका निश्चित अक्षरगणवृत्त, बहर किंवा मात्रावृत्ताची सातत्यपूर्ण जुळणी आढळली नाही.`
      );
      reasons.push("प्रत्येक ओळीची अक्षरसंख्या व मात्रा रचना स्वतंत्र असल्याने मुक्तछंद अधिक संभाव्य आहे.");
      return reasons;
    }

    const pctMatch = Math.round(avgMatch * 100);
    reasons.push(
      `${totalLines} पैकी ${exactLines} ओळी ${meter.name} (${meter.categoryLabel}) च्या रचनेशी थेट जुळतात (सरासरी जुळणी ${pctMatch}%).`
    );

    if (meter.ganaInfo) {
      reasons.push(`आकृतीबंध: ${meter.ganaInfo}.`);
    }

    if (totalYati > 0) {
      if (totalYatiRespected === totalYati) {
        reasons.push(`सर्व ${totalYati} यतिस्थानांवर शब्दविराम (यति) अचूक पाळला गेला आहे.`);
      } else if (totalYatiRespected > 0) {
        reasons.push(
          `${totalYati} पैकी ${totalYatiRespected} यतिस्थानांवर शब्दविराम जुळतो; उर्वरित ठिकाणी सौम्य यतिभंग आढळतो.`
        );
      } else {
        reasons.push("लघु–गुरु क्रम जुळत असला तरी या रचनेत यतिभंग आढळतो.");
      }
    }

    if (meter.category === "ghazal") {
      if (structure.hasMatla) {
        reasons.push("पहिले दोन चरण (मतला) यमकबद्ध असल्याने गझल बहराला प्राधान्य दिले गेले.");
      }
      if (structure.isEvenLines && structure.ghazalRhymeRatio >= 0.5) {
        reasons.push("सम ओळींमधील काफिया–रदीफ यमकामुळे गझल रचना स्पष्ट होते.");
      }
    }

    if (aghataResolutions > 0) {
      reasons.push(
        `${aghataResolutions} ओळींमधील जोडाक्षर आघाताची संदिग्धता या वृत्तानुसार सोडवली गेली (खाली क्लिक करून तुम्ही ती बदलू शकता).`
      );
    }

    return reasons;
  }

  /**
   * Main entry point: analyzes a full Marathi kavya and returns probabilistic meter rankings
   * plus interactive line-by-line scansion.
   */
  function analyzeKavya(rawText, overrides = {}) {
    if (typeof rawText !== "string" || !rawText.trim()) {
      return {
        valid: false,
        error: "कृपया विश्लेषणासाठी काव्य, गझल किंवा कवितेच्या ओळी लिहा.",
      };
    }

    const rawLines = rawText
      .normalize("NFC")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    const tokenizedLines = [];
    for (const rawLine of rawLines) {
      const words = tokenizeLine(rawLine);
      if (words.length > 0) {
        tokenizedLines.push({ rawText: rawLine, words });
      }
    }

    if (tokenizedLines.length === 0) {
      return {
        valid: false,
        error: "दिलेल्या मजकुरात देवनागरी शब्द आढळले नाहीत.",
      };
    }

    const wordCache = new Map();
    const lineScansList = tokenizedLines.map((line, idx) =>
      buildLineScans(idx, line.words, wordCache, overrides)
    );

    const structure = extractStructure(tokenizedLines);
    const meters = VruttaDB.getMeters();
    const evaluations = meters.map((m) => evaluateMeter(m, lineScansList, structure));

    evaluations.sort((a, b) => b.avgScore - a.avgScore);

    // Top 5 distinct meters + Muktachhand baseline
    const topEvaluations = evaluations.slice(0, 5);
    const bestAvgMatch = topEvaluations[0] ? topEvaluations[0].avgMatch : 0;

    // Muktachhand rises when no meter fits cleanly
    const muktaScore =
      bestAvgMatch >= 0.85
        ? 0.35
        : bestAvgMatch >= 0.7
        ? 0.62
        : 0.92;

    const muktaEval = {
      meter: {
        id: "muktachhand",
        name: "मुक्तछंद",
        category: "muktachhand",
        categoryLabel: VruttaDB.CATEGORY_LABELS.muktachhand,
        ganaInfo: "नियमित वृत्तबंधनाशिवाय भावानुसारी लय",
        description: "अक्षरगण, मात्रा किंवा यमक यांचे कठोर बंधन नसलेली आधुनिक काव्यरचना.",
      },
      avgScore: muktaScore,
      avgMatch: 1 - bestAvgMatch * 0.5,
      exactLines: 0,
      totalLines: tokenizedLines.length,
      totalYatiRespected: 0,
      totalYati: 0,
      aghataResolutions: 0,
      chosenLineScans: topEvaluations[0] ? topEvaluations[0].chosenLineScans : [],
    };

    const pool = [...topEvaluations, muktaEval];
    const TEMPERATURE = 8.5;
    const maxS = Math.max(...pool.map((p) => p.avgScore));
    const exps = pool.map((p) => Math.exp((p.avgScore - maxS) * TEMPERATURE));
    const sumExp = exps.reduce((a, b) => a + b, 0);

    const ranked = pool
      .map((ev, idx) => ({
        ev,
        prob: Math.round((exps[idx] / sumExp) * 100),
      }))
      .sort((a, b) => b.prob - a.prob)
      .slice(0, 5);

    // Adjust rounding so top items sum to 100%
    const totalPct = ranked.reduce((s, r) => s + r.prob, 0);
    if (ranked.length > 0 && totalPct !== 100) {
      ranked[0].prob = Math.max(1, ranked[0].prob + (100 - totalPct));
    }

    const topMeters = ranked.map(({ ev, prob }) => ({
      id: ev.meter.id,
      name: ev.meter.name,
      category: ev.meter.category,
      categoryLabel: ev.meter.categoryLabel,
      probability: prob,
      avgMatch: Math.round(ev.avgMatch * 100),
      exactLines: ev.exactLines,
      totalLines: ev.totalLines,
      ganaInfo: ev.meter.ganaInfo || "",
      description: ev.meter.description || "",
      explanation: buildExplanation(ev, structure),
    }));

    // Line-by-line details aligned to the #1 candidate
    const primaryEval = ranked[0].ev;
    const lines = tokenizedLines.map((line, idx) => {
      const chosen = primaryEval.chosenLineScans[idx];
      const scan = chosen.scan;
      return {
        lineIndex: idx,
        rawText: line.rawText,
        aksharas: scan.aksharas,
        weights: scan.weights,
        totalAksharas: scan.totalAksharas,
        totalMatras: scan.totalMatras,
        words: scan.chosenWords,
        junctions: scan.chosenJunctions,
        aghataNotes: scan.aghataNotes,
        matchPercent: Math.round(chosen.matchScore * 100),
        yatiPositions: primaryEval.meter.yati || [],
        yatiType: primaryEval.meter.matchType === "matra" ? "matra" : "akshara",
      };
    });

    const totalWords = tokenizedLines.reduce((s, l) => s + l.words.length, 0);
    const overrideCount = Object.keys(overrides).length;

    return {
      valid: true,
      lineCount: tokenizedLines.length,
      wordCount: totalWords,
      overrideCount,
      structure,
      topMeters,
      lines,
    };
  }

  return {
    tokenizeLine,
    analyzeKavya,
  };
});
