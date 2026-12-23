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
    let ghazalOddRhymes = 0;
    let ghazalOddTotal = 0;
    if (n >= 4) {
      const targetKey = rhymeKeys[1] || rhymeKeys[0];
      for (let i = 2; i < n; i += 1) {
        if (i % 2 === 1) {
          ghazalEvenTotal += 1;
          if (linesRhyme(rhymeKeys[i], targetKey)) {
            ghazalEvenRhymes += 1;
          }
        } else {
          ghazalOddTotal += 1;
          if (linesRhyme(rhymeKeys[i], targetKey)) {
            ghazalOddRhymes += 1;
          }
        }
      }
    }
    const ghazalRhymeRatio =
      ghazalEvenTotal > 0 ? ghazalEvenRhymes / ghazalEvenTotal : hasMatla ? 0.7 : 0;
    const isMonorhymeStanza =
      n >= 4 && ghazalOddTotal > 0 && ghazalOddRhymes === ghazalOddTotal && ghazalRhymeRatio === 1;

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
      isMonorhymeStanza,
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
            const wReasons = (cand.reasons || []).slice();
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
                wReasons[wReasons.length - 1] =
                  `पुढील ‘${junc.rightWord}’ शब्दाच्या सुरुवातीच्या जोडाक्षराचा पदान्त आघात मानल्यामुळे गुरू (गा = २ मात्रा).`;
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
                reasons: wReasons,
                candidates: anal.candidates.map((c) => ({
                  patternLg: c.patternLg,
                  weights: c.weights,
                  aksharas: c.aksharas,
                  reasons: c.reasons || [],
                  note: c.note || "",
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
  function scorePatternLine(meter, scan, lineIdx = 0) {
    let bestPatternScore = 0;
    const n = scan.weights.length;
    const targets = meter.isArdhasama
      ? [meter.compiledPatterns[lineIdx % meter.compiledPatterns.length]]
      : meter.compiledPatterns;

    for (const target of targets) {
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
    let bestDiff = Infinity;
    let usingShortCharana = false;

    if (meter.lineMatras) {
      for (const tm of meter.lineMatras) {
        const d = Math.abs(scan.totalMatras - tm);
        if (d < bestDiff) {
          bestDiff = d;
        }
      }
    }

    if (meter.pairedLineMatras) {
      const pairTarget = meter.pairedLineMatras[lineIdx % meter.pairedLineMatras.length];
      const d = Math.abs(scan.totalMatras - pairTarget);
      if (d < bestDiff) {
        bestDiff = d;
      }
    }

    if (meter.alternatingCharanaMatras) {
      const altTarget = meter.alternatingCharanaMatras[lineIdx % 2];
      const altDiff = Math.abs(scan.totalMatras - altTarget);
      if (altDiff < bestDiff) {
        bestDiff = altDiff;
        usingShortCharana = true;
      }
    }

    if (meter.charanaMatras) {
      const charanaTarget = meter.charanaMatras[lineIdx % meter.charanaMatras.length];
      const charanaDiff = Math.abs(scan.totalMatras - charanaTarget);
      if (charanaDiff < bestDiff) {
        bestDiff = charanaDiff;
        usingShortCharana = true;
      }
    }

    let baseScore = 0;
    let exactMatch = false;
    if (bestDiff === 0) {
      baseScore = 0.92;
      exactMatch = true;
    } else if (bestDiff === 1) {
      baseScore = 0.58;
    } else if (bestDiff === 2) {
      baseScore = 0.32;
    } else {
      baseScore = Math.max(0, 0.25 - (bestDiff - 2) * 0.06);
    }

    // Avartan alignment (check no Guru splits across matra group boundaries)
    let avartanAdjust = 0;
    let avartanPenalty = 0;
    if (!usingShortCharana && meter.avartan && bestDiff <= 1) {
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
        if (ratio >= 0.99) {
          avartanAdjust = 0.06;
        } else {
          avartanAdjust = -0.06 * (1 - ratio);
          avartanPenalty = 0.06 * (1 - ratio);
        }
      }
    }

    // Yati check at matra index (only for full paired-line form)
    let yatiRespected = 0;
    let yatiTotal = 0;
    let yatiAdjust = 0;
    let yatiMatchPenalty = 0;
    if (!usingShortCharana && meter.yati && bestDiff <= 1) {
      for (const y of meter.yati) {
        if (y < scan.totalMatras) {
          yatiTotal += 1;
          if (scan.wordEndMatras.has(y)) {
            yatiRespected += 1;
            yatiAdjust += 0.04;
          } else if (scan.matraPrefixSums.has(y)) {
            yatiAdjust -= 0.02;
            yatiMatchPenalty += 0.08;
          } else {
            yatiAdjust -= 0.08;
            yatiMatchPenalty += 0.5 / meter.yati.length;
          }
        }
      }
    }

    const cappedPenalty = Math.min(0.5, yatiMatchPenalty);
    const matchScore = exactMatch
      ? Math.max(0, 1.0 - cappedPenalty)
      : Math.max(0, Math.min(1, baseScore) - cappedPenalty * 0.5);
    const combined = Math.max(0, Math.min(1.02, baseScore + avartanAdjust + yatiAdjust));
    return {
      matchScore,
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
      const s = diff === 0 ? 1.0 : diff === 1 ? 0.65 : Math.max(0, 0.35 - diff * 0.1);
      return { matchScore: s, combinedScore: s, yatiRespected: 0, yatiTotal: 0 };
    }

    if (meter.chhandKind === "lahan_abhang") {
      const diff = Math.abs(ak - 8);
      const s = diff === 0 ? 1.0 : diff === 1 ? 0.68 : Math.max(0, 0.35 - diff * 0.1);
      return { matchScore: s, combinedScore: s, yatiRespected: 0, yatiTotal: 0 };
    }

    if (meter.chhandKind === "ghanakshari") {
      const target = meter.aksharaCount || 31;
      const diff = Math.abs(ak - target);
      let s = diff === 0 ? 0.96 : diff === 1 ? 0.72 : Math.max(0, 0.35 - diff * 0.08);
      let yatiRespected = 0;
      let yatiTotal = 0;
      let yatiAdjust = 0;
      if (meter.yati && meter.yati.length > 0) {
        for (const y of meter.yati) {
          if (y < ak) {
            yatiTotal += 1;
            if (scan.wordEndAksharas.has(y)) {
              yatiRespected += 1;
              yatiAdjust += 0.02;
            } else {
              yatiAdjust -= 0.04;
            }
          }
        }
      }
      if (meter.requireAntyaGuru && diff <= 1 && scan.weights.length > 0) {
        if (scan.weights[scan.weights.length - 1] === 2) {
          s += 0.04;
        } else {
          s -= 0.06;
        }
      }
      const matchScore = Math.max(0, Math.min(1, s));
      const combinedScore = Math.max(0, Math.min(1.03, s + yatiAdjust));
      return { matchScore, combinedScore, yatiRespected, yatiTotal };
    }

    // Ovi
    const pos = lineIdx % 4;
    let s = 0.2;
    if (pos < 3) {
      s = ak >= 6 && ak <= 9 ? 1.0 : Math.max(0, 0.6 - Math.abs(ak - 7.5) * 0.12);
    } else {
      s = ak >= 3 && ak <= 6 ? 1.0 : Math.max(0, 0.6 - Math.abs(ak - 4.5) * 0.15);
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
          res = scorePatternLine(meter, scan, i);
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

    if (meter.stanzaLines) {
      if (n < meter.stanzaLines || n % meter.stanzaLines !== 0) {
        avgScore -= 0.25;
      } else if (meter.id === "kundaliya" && chosenLineScans.length >= 6) {
        const firstWords = chosenLineScans[0].scan.chosenWords;
        const lastWords = chosenLineScans[5].scan.chosenWords;
        const firstWord = firstWords.length > 0 ? firstWords[0].word : "";
        const lastWord = lastWords.length > 0 ? lastWords[lastWords.length - 1].word : "";
        if (firstWord && lastWord && firstWord === lastWord) {
          avgScore += 0.06;
        } else {
          avgScore -= 0.08;
        }
      }
    }

    if (meter.category === "ghazal") {
      if (structure.hasMatla && !structure.isMonorhymeStanza) avgScore += 0.07;
      if (structure.ghazalRhymeRatio >= 0.5 && !structure.isMonorhymeStanza) avgScore += 0.05;
      if (!structure.isEvenLines && n > 1) avgScore -= 0.06;
    } else if (meter.category === "aksharaganavrutta") {
      if ((!structure.hasMatla || structure.isMonorhymeStanza) && n >= 2) avgScore += 0.03;
    } else if (meter.category === "chhand") {
      if (meter.chhandKind === "ovi") {
        avgScore += structure.oviRhymeRatio >= 0.5 ? 0.06 : -0.15;
      } else if (meter.chhandKind === "motha_abhang") {
        avgScore += structure.abhangRhymeRatio >= 0.5 ? 0.05 : -0.08;
      }
      if (meter.chhandKind === "ghanakshari") {
        if (n < 2) avgScore -= 0.04;
      } else if (n < 4) {
        avgScore -= 0.12;
      }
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

  const DEVANAGARI_DIGITS = ["०", "१", "२", "३", "४", "५", "६", "७", "८", "९"];

  function toMarathiDigits(num) {
    return String(num)
      .split("")
      .map((ch) => (ch >= "0" && ch <= "9" ? DEVANAGARI_DIGITS[Number(ch)] : ch))
      .join("");
  }

  function formatLineByGana(scan, meter) {
    if (!scan || !scan.aksharas || scan.aksharas.length === 0) return "";
    if (meter.category === "aksharaganavrutta" && scan.aksharas.length >= 6) {
      const groups = [];
      for (let i = 0; i < scan.aksharas.length; i += 3) {
        groups.push(scan.aksharas.slice(i, i + 3).join(" "));
      }
      return groups.join(" · ");
    }
    return scan.aksharas.join(" ");
  }

  function formatWeightWord(w) {
    return w === 2 ? "गा (गुरू)" : "ल (लघू)";
  }

  function pickClosestPattern(meter, scan, lineIdx) {
    const targets = meter.isArdhasama
      ? [meter.compiledPatterns[lineIdx % meter.compiledPatterns.length]]
      : meter.compiledPatterns;
    let bestTarget = targets[0];
    let bestScore = -1;
    for (const target of targets) {
      const m = target.length;
      const n = scan.weights.length;
      const minLen = Math.min(n, m);
      let matches = 0;
      for (let i = 0; i < minLen; i += 1) {
        if (scan.weights[i] === target[i]) matches += 1;
      }
      const s = matches / Math.max(n, m) - Math.abs(n - m) * 0.14;
      if (s > bestScore) {
        bestScore = s;
        bestTarget = target;
      }
    }
    return bestTarget;
  }

  function getMatraLineTarget(meter, scan, lineIdx) {
    const candidates = [];
    if (meter.lineMatras) {
      for (const tm of meter.lineMatras) {
        candidates.push({ target: tm, shortMode: false });
      }
    }
    if (meter.pairedLineMatras) {
      candidates.push({
        target: meter.pairedLineMatras[lineIdx % meter.pairedLineMatras.length],
        shortMode: false,
      });
    }
    if (meter.alternatingCharanaMatras) {
      candidates.push({
        target: meter.alternatingCharanaMatras[lineIdx % 2],
        shortMode: true,
      });
    }
    if (meter.charanaMatras) {
      candidates.push({
        target: meter.charanaMatras[lineIdx % meter.charanaMatras.length],
        shortMode: true,
      });
    }
    let best = candidates[0] || { target: scan.totalMatras, shortMode: false };
    let bestDiff = Infinity;
    for (const c of candidates) {
      const d = Math.abs(scan.totalMatras - c.target);
      if (d < bestDiff) {
        bestDiff = d;
        best = c;
      }
    }
    return best;
  }

  function buildLineDiagnostics(meter, chosen, lineIdx, rawText, totalLines) {
    const scan = chosen.scan;
    const matchPercent = Math.round(chosen.matchScore * 100);
    const matchReasons = [];
    const mismatchReasons = [];
    const yatiChecks = [];
    const avartanChecks = [];
    let aksharaChecks = null;
    let expectedLabel = "";
    const actualLabel = `${toMarathiDigits(scan.totalAksharas)} अक्षरे · ${toMarathiDigits(
      scan.totalMatras
    )} मात्रा`;

    if (meter.id === "muktachhand") {
      matchReasons.push(
        "ओळीची लय व शब्दरचना कडक गण–मात्रा बंधनाशिवाय भावानुसारी मोकळी आहे."
      );
      return {
        lineIndex: lineIdx,
        rawText,
        aksharas: scan.aksharas,
        weights: scan.weights,
        totalAksharas: scan.totalAksharas,
        totalMatras: scan.totalMatras,
        words: scan.chosenWords,
        junctions: scan.chosenJunctions,
        aghataNotes: scan.aghataNotes,
        matchPercent,
        yatiPositions: [],
        yatiType: "akshara",
        status: "match",
        statusLabel: "मुक्तछंद लय",
        expectedLabel: "कोणतेही ठराविक अक्षर–मात्रा बंधन नाही",
        actualLabel,
        aksharaChecks: null,
        yatiChecks,
        avartanChecks,
        lineMatchReasons: matchReasons,
        lineMismatchReasons: mismatchReasons,
      };
    }

    if (meter.matchType === "pattern") {
      const target = pickClosestPattern(meter, scan, lineIdx);
      const expectedLg = target.map((w) => (w === 2 ? "गा" : "ल")).join(" ");
      expectedLabel = `${toMarathiDigits(target.length)} अक्षरे (${expectedLg})`;
      aksharaChecks = scan.weights.map((w, idx) => {
        if (idx >= target.length) {
          return {
            index: idx,
            expectedWeight: null,
            actualWeight: w,
            matched: false,
            relaxedAntya: false,
            explanation: `${toMarathiDigits(idx + 1)}वे अक्षर जास्त आहे — या वृत्तात फक्त ${toMarathiDigits(
              target.length
            )} अक्षरे हवीत.`,
          };
        }
        const exp = target[idx];
        const exact = w === exp;
        const isLast = idx === target.length - 1 && scan.weights.length === target.length;
        const relaxedAntya = !exact && isLast && Boolean(meter.allowAntyaGuru);
        let explanation = "";
        if (exact) {
          explanation = `${toMarathiDigits(idx + 1)}व्या स्थानी ‘${
            exp === 2 ? "गा" : "ल"
          }’ हवे होते आणि येथे ‘${w === 2 ? "गा" : "ल"}’ च आले — म्हणून बरोबर जुळले.`;
        } else if (relaxedAntya) {
          explanation = `शेवटच्या स्थानी ‘${exp === 2 ? "गा" : "ल"}’ अपेक्षित होते, पण येथे ‘${
            w === 2 ? "गा" : "ल"
          }’ आले आहे; पादान्त सवलतीमुळे हे चालून जाते.`;
        } else {
          explanation = `${toMarathiDigits(idx + 1)}व्या स्थानी ${formatWeightWord(
            exp
          )} हवे होते, पण येथे ${formatWeightWord(w)} आले आहे.`;
        }
        return {
          index: idx,
          expectedWeight: exp,
          actualWeight: w,
          matched: exact || relaxedAntya,
          relaxedAntya,
          explanation,
        };
      });

      const exactCount = aksharaChecks.filter(
        (c) => c.expectedWeight !== null && c.actualWeight === c.expectedWeight
      ).length;
      const badPositions = aksharaChecks
        .filter((c) => !c.matched && c.expectedWeight !== null)
        .map((c) => toMarathiDigits(c.index + 1));
      const relaxedLast = aksharaChecks.some((c) => c.relaxedAntya);

      if (scan.totalAksharas === target.length) {
        matchReasons.push(
          `अक्षरसंख्या बरोबर ${toMarathiDigits(target.length)} अक्षरे आहे.`
        );
      } else if (scan.totalAksharas > target.length) {
        mismatchReasons.push(
          `या ओळीत ${toMarathiDigits(target.length)} ऐवजी ${toMarathiDigits(
            scan.totalAksharas
          )} अक्षरे आहेत (${toMarathiDigits(scan.totalAksharas - target.length)} अक्षर जास्त).`
        );
      } else {
        mismatchReasons.push(
          `या ओळीत ${toMarathiDigits(target.length)} ऐवजी ${toMarathiDigits(
            scan.totalAksharas
          )} अक्षरे आहेत (${toMarathiDigits(target.length - scan.totalAksharas)} अक्षर कमी).`
        );
      }

      if (badPositions.length === 0 && scan.totalAksharas === target.length) {
        matchReasons.push(
          relaxedLast
            ? "सर्व अक्षरांचा लघु–गुरु क्रम जुळतो (शेवटच्या अक्षरास पादान्त सवलत लागू)."
            : "सर्व अक्षरांचा लघु–गुरु क्रम अचूक जुळतो."
        );
      } else if (badPositions.length > 0) {
        if (exactCount > 0) {
          matchReasons.push(
            `${toMarathiDigits(target.length)} पैकी ${toMarathiDigits(
              exactCount
            )} अक्षरांचे लघु–गुरु स्थान जुळते.`
          );
        }
        mismatchReasons.push(
          `${badPositions.join(", ")}व्या अक्षरावर अपेक्षित लघु–गुरु क्रम जुळत नाही.`
        );
      }

      if (meter.yati && meter.yati.length > 0) {
        for (const y of meter.yati) {
          if (y < scan.totalAksharas) {
            const ok = scan.wordEndAksharas.has(y);
            yatiChecks.push({
              position: y,
              unit: "अक्षर",
              respected: ok,
              explanation: ok
                ? `${toMarathiDigits(y)}व्या अक्षरावर शब्द पूर्ण होतो — यति (थांबा) अचूक पाळला गेला.`
                : `${toMarathiDigits(y)}व्या अक्षरावर शब्द अर्धवट तुटतो — येथे यतिभंग झाला आहे.`,
            });
            if (ok) {
              matchReasons.push(`${toMarathiDigits(y)}व्या अक्षरावर यति (विराम) पाळली गेली.`);
            } else {
              mismatchReasons.push(`${toMarathiDigits(y)}व्या अक्षरावर शब्द न संपल्यामुळे यतिभंग होतो.`);
            }
          }
        }
      }
    } else if (meter.matchType === "anushtup") {
      const isDouble = scan.totalAksharas >= 12;
      const targetLen = isDouble ? 16 : 8;
      expectedLabel = isDouble
        ? "१६ अक्षरे (८ + ८ श्लोक चरण)"
        : "८ अक्षरे (५वे लघू, ६वे गुरू)";
      if (scan.totalAksharas === 8 || scan.totalAksharas === 16) {
        matchReasons.push(`अक्षरसंख्या अचूक ${toMarathiDigits(scan.totalAksharas)} आहे.`);
        const slices =
          scan.totalAksharas === 16
            ? [
                { offset: 0, even: false },
                { offset: 8, even: true },
              ]
            : [{ offset: 0, even: lineIdx % 2 === 1 }];
        aksharaChecks = scan.weights.map((w, idx) => ({
          index: idx,
          expectedWeight: null,
          actualWeight: w,
          matched: true,
          relaxedAntya: false,
          explanation: `${toMarathiDigits(idx + 1)}व्या अक्षरावर बंधन नाही (${formatWeightWord(w)}).`,
        }));
        for (const sl of slices) {
          const rules = [
            { pos: sl.offset + 4, exp: 1, label: "५वे अक्षर लघू" },
            { pos: sl.offset + 5, exp: 2, label: "६वे अक्षर गुरू" },
            {
              pos: sl.offset + 6,
              exp: sl.even ? 1 : 2,
              label: sl.even ? "सम चरणात ७वे लघू" : "विषम चरणात ७वे गुरू",
            },
          ];
          for (const r of rules) {
            const actual = scan.weights[r.pos];
            const ok = actual === r.exp;
            aksharaChecks[r.pos] = {
              index: r.pos,
              expectedWeight: r.exp,
              actualWeight: actual,
              matched: ok,
              relaxedAntya: false,
              explanation: ok
                ? `अनुष्टुप नियमानुसार ${r.label} हवे — येथे तसेच आले (जुळले).`
                : `अनुष्टुप नियमानुसार ${r.label} हवे होते, पण येथे ${formatWeightWord(actual)} आले.`,
            };
            if (ok) {
              matchReasons.push(`${r.label} हा नियम पाळला गेला.`);
            } else {
              mismatchReasons.push(`${r.label} अपेक्षित होते, पण जुळले नाही.`);
            }
          }
        }
        if (scan.totalAksharas === 16) {
          const ok = scan.wordEndAksharas.has(8);
          yatiChecks.push({
            position: 8,
            unit: "अक्षर",
            respected: ok,
            explanation: ok
              ? "८व्या अक्षरावर पहिला चरण पूर्ण होतो (यति बरोबर)."
              : "८व्या अक्षरावर शब्द पूर्ण होत नसल्याने चरण विभाजन तुटते.",
          });
        }
      } else {
        mismatchReasons.push(
          `अनुष्टुप चरणासाठी ${toMarathiDigits(targetLen)} अक्षरे हवीत, पण येथे ${toMarathiDigits(
            scan.totalAksharas
          )} अक्षरे आहेत.`
        );
      }
    } else if (meter.matchType === "matra") {
      const targetInfo = getMatraLineTarget(meter, scan, lineIdx);
      const targetMatras = targetInfo.target;
      expectedLabel = `${toMarathiDigits(targetMatras)} मात्रा`;
      const diff = scan.totalMatras - targetMatras;
      if (diff === 0) {
        matchReasons.push(`ओळीतील एकूण मात्रा बरोबर ${toMarathiDigits(targetMatras)} आहेत.`);
      } else if (diff > 0) {
        mismatchReasons.push(
          `${toMarathiDigits(targetMatras)} ऐवजी ${toMarathiDigits(
            scan.totalMatras
          )} मात्रा आहेत (${toMarathiDigits(diff)} मात्रा जास्त).`
        );
      } else {
        mismatchReasons.push(
          `${toMarathiDigits(targetMatras)} ऐवजी ${toMarathiDigits(
            scan.totalMatras
          )} मात्रा आहेत (${toMarathiDigits(-diff)} मात्रा कमी).`
        );
      }

      if (!targetInfo.shortMode && meter.avartan && Math.abs(diff) <= 1) {
        let pos = 0;
        let brokenAt = [];
        for (let g = 0; g < meter.avartan.length - 1; g += 1) {
          pos += meter.avartan[g];
          if (pos < scan.totalMatras) {
            const aligned = scan.matraPrefixSums.has(pos);
            avartanChecks.push({
              position: pos,
              aligned,
              explanation: aligned
                ? `${toMarathiDigits(pos)}व्या मात्रेवर तालगट (आवर्तन) स्वच्छ पूर्ण होतो.`
                : `${toMarathiDigits(pos)}व्या मात्रेवर गुरू अक्षर मधोमध विभागले गेले आहे (आवर्तन तुटले).`,
            });
            if (!aligned) brokenAt.push(toMarathiDigits(pos));
          }
        }
        if (avartanChecks.length > 0 && brokenAt.length === 0) {
          matchReasons.push(
            `तालगट / आवर्तन (${meter.avartan.map(toMarathiDigits).join("+")}) बरोबर जुळतात.`
          );
        } else if (brokenAt.length > 0) {
          mismatchReasons.push(
            `${brokenAt.join(", ")}व्या मात्रेवर गुरू अक्षरामुळे तालगट (आवर्तन) तुटतो.`
          );
        }
      }

      if (!targetInfo.shortMode && meter.yati && Math.abs(diff) <= 1) {
        for (const y of meter.yati) {
          if (y < scan.totalMatras) {
            const wordOk = scan.wordEndMatras.has(y);
            const prefixOk = scan.matraPrefixSums.has(y);
            yatiChecks.push({
              position: y,
              unit: "मात्रा",
              respected: wordOk,
              explanation: wordOk
                ? `${toMarathiDigits(y)}व्या मात्रेवर शब्द पूर्ण होतो — यति (थांबा) अचूक जुळली.`
                : prefixOk
                ? `${toMarathiDigits(y)}व्या मात्रेवर अक्षर संपते, पण शब्द अर्धवट असल्याने सौम्य यतिभंग होतो.`
                : `${toMarathiDigits(y)}व्या मात्रेवर गुरू अक्षर मधेच येत असल्याने यतिभंग झाला आहे.`,
            });
            if (wordOk) {
              matchReasons.push(`${toMarathiDigits(y)}व्या मात्रेवर शब्दविराम (यति) जुळला.`);
            } else {
              mismatchReasons.push(`${toMarathiDigits(y)}व्या मात्रेवर शब्द पूर्ण होत नसल्याने यतिभंग.`);
            }
          }
        }
      }
    } else if (meter.matchType === "chhand") {
      if (meter.chhandKind === "motha_abhang") {
        const target =
          totalLines >= 4 && totalLines % 4 === 0
            ? meter.charanaAksharas[lineIdx % 4]
            : meter.pairAksharas[lineIdx % 2];
        expectedLabel = `${toMarathiDigits(target)} अक्षरे`;
        if (scan.totalAksharas === target) {
          matchReasons.push(`या चरणात अचूक ${toMarathiDigits(target)} अक्षरे आहेत.`);
        } else {
          mismatchReasons.push(
            `या चरणात ${toMarathiDigits(target)} ऐवजी ${toMarathiDigits(
              scan.totalAksharas
            )} अक्षरे आहेत.`
          );
        }
      } else if (meter.chhandKind === "lahan_abhang") {
        expectedLabel = "८ अक्षरे";
        if (scan.totalAksharas === 8) {
          matchReasons.push("या चरणात अचूक ८ अक्षरे आहेत.");
        } else {
          mismatchReasons.push(
            `लहान अभंगासाठी ८ ऐवजी ${toMarathiDigits(scan.totalAksharas)} अक्षरे आहेत.`
          );
        }
      } else if (meter.chhandKind === "ghanakshari") {
        const target = meter.aksharaCount || 31;
        expectedLabel = `${toMarathiDigits(target)} अक्षरे`;
        if (scan.totalAksharas === target) {
          matchReasons.push(`अक्षरसंख्या बरोबर ${toMarathiDigits(target)} आहे.`);
        } else {
          mismatchReasons.push(
            `${toMarathiDigits(target)} ऐवजी ${toMarathiDigits(scan.totalAksharas)} अक्षरे आहेत.`
          );
        }
        if (meter.yati) {
          for (const y of meter.yati) {
            if (y < scan.totalAksharas) {
              const ok = scan.wordEndAksharas.has(y);
              yatiChecks.push({
                position: y,
                unit: "अक्षर",
                respected: ok,
                explanation: ok
                  ? `${toMarathiDigits(y)}व्या अक्षरावर शब्द पूर्ण होतो (यति बरोबर).`
                  : `${toMarathiDigits(y)}व्या अक्षरावर शब्द तुटल्याने यतिभंग होतो.`,
              });
              if (ok) {
                matchReasons.push(`${toMarathiDigits(y)}व्या अक्षरावर यति जुळली.`);
              } else {
                mismatchReasons.push(`${toMarathiDigits(y)}व्या अक्षरावर यतिभंग.`);
              }
            }
          }
        }
        if (meter.requireAntyaGuru && scan.weights.length > 0) {
          const isGuru = scan.weights[scan.weights.length - 1] === 2;
          if (isGuru) {
            matchReasons.push("शेवटचे अक्षर गुरू (गा) असल्याने मनहरण घनाक्षरीचा नियम पाळला गेला.");
          } else {
            mismatchReasons.push("मनहरण घनाक्षरीत शेवटचे अक्षर गुरू हवे, येथे लघू आले आहे.");
          }
        }
      } else {
        const pos = lineIdx % 4;
        const minAk = pos < 3 ? 6 : 3;
        const maxAk = pos < 3 ? 9 : 6;
        expectedLabel = `${toMarathiDigits(minAk)}–${toMarathiDigits(maxAk)} अक्षरे`;
        if (scan.totalAksharas >= minAk && scan.totalAksharas <= maxAk) {
          matchReasons.push(
            `ओवीच्या ${toMarathiDigits(pos + 1)}थ्या चरणासाठी ${toMarathiDigits(
              scan.totalAksharas
            )} अक्षरे योग्य मर्यादेत आहेत.`
          );
        } else {
          mismatchReasons.push(
            `ओवीच्या ${toMarathiDigits(pos + 1)}थ्या चरणात ${expectedLabel} अपेक्षित, येथे ${toMarathiDigits(
              scan.totalAksharas
            )} अक्षरे आहेत.`
          );
        }
      }
    }

    const hasYatiBreak = yatiChecks.some((y) => !y.respected);
    const hasAvartanBreak = avartanChecks.some((a) => !a.aligned);
    let status = "mismatch";
    let statusLabel = "जुळले नाही";
    if (mismatchReasons.length === 0 && !hasYatiBreak && !hasAvartanBreak && chosen.matchScore >= 0.99) {
      status = "match";
      statusLabel = "पूर्ण जुळले";
    } else if (chosen.matchScore >= 0.9 && mismatchReasons.length === 0) {
      status = "match";
      statusLabel = "सवलतीसह जुळले";
    } else if (chosen.matchScore >= 0.5) {
      status = "partial";
      statusLabel = "अंशत: जुळले";
    }

    return {
      lineIndex: lineIdx,
      rawText,
      aksharas: scan.aksharas,
      weights: scan.weights,
      totalAksharas: scan.totalAksharas,
      totalMatras: scan.totalMatras,
      words: scan.chosenWords,
      junctions: scan.chosenJunctions,
      aghataNotes: scan.aghataNotes,
      matchPercent,
      yatiPositions: meter.yati || [],
      yatiType: meter.matchType === "matra" ? "matra" : "akshara",
      status,
      statusLabel,
      expectedLabel,
      actualLabel,
      aksharaChecks,
      yatiChecks,
      avartanChecks,
      lineMatchReasons: matchReasons,
      lineMismatchReasons: mismatchReasons,
    };
  }

  function buildMeterDiagnostics(evalRes, tokenizedLines, structure) {
    const { meter, chosenLineScans, exactLines, totalLines, avgMatch } = evalRes;
    const lines = tokenizedLines.map((line, idx) =>
      buildLineDiagnostics(meter, chosenLineScans[idx], idx, line.rawText, totalLines)
    );

    const matchPoints = [];
    const mismatchPoints = [];
    const ruleSummary = meter.description || meter.ganaInfo || "";

    if (meter.id === "muktachhand") {
      matchPoints.push(
        "ओळींमधील अक्षरसंख्या व मात्रा वेगवेगळ्या असल्याने ही रचना मुक्तछंदात मोडते."
      );
      return {
        ruleSummary,
        matchPoints,
        mismatchPoints,
        matchedLineCount: lines.length,
        unmatchedLineCount: 0,
        lines,
      };
    }

    const fullMatches = lines.filter((l) => l.status === "match").length;
    const partialLines = lines.filter((l) => l.status === "partial").length;
    const badLines = lines.filter((l) => l.status === "mismatch").length;

    if (fullMatches > 0) {
      matchPoints.push(
        `${toMarathiDigits(totalLines)} पैकी ${toMarathiDigits(
          fullMatches
        )} ${fullMatches === 1 ? "ओळ" : "ओळी"} या वृत्ताच्या नियमांशी थेट जुळतात (सरासरी ${toMarathiDigits(
          Math.round(avgMatch * 100)
        )}%).`
      );
    } else if (exactLines > 0) {
      matchPoints.push(
        `${toMarathiDigits(totalLines)} पैकी ${toMarathiDigits(exactLines)} ओळी मूळ मापाशी जुळतात.`
      );
    }

    if (partialLines > 0) {
      mismatchPoints.push(
        `${toMarathiDigits(partialLines)} ${partialLines === 1 ? "ओळीत" : "ओळींत"} काही अक्षरे किंवा मात्रा जुळतात, पण किरकोळ विसंगती आहे.`
      );
    }
    if (badLines > 0) {
      mismatchPoints.push(
        `${toMarathiDigits(badLines)} ${badLines === 1 ? "ओळ" : "ओळी"} या वृत्ताच्या रचनेशी जुळत नाहीत.`
      );
    }

    // Aggregate per-line mismatches clearly (limit to concise readable bullets)
    lines.forEach((line) => {
      for (const msg of line.lineMismatchReasons) {
        mismatchPoints.push(`ओळ ${toMarathiDigits(line.lineIndex + 1)}: ${msg}`);
      }
    });

    if (meter.category === "ghazal") {
      if (structure.hasMatla && !structure.isMonorhymeStanza) {
        matchPoints.push("पहिल्या दोन ओळींत यमक (मतला) असल्यामुळे गझल स्वरूप जुळते.");
      } else if (totalLines >= 2 && !structure.hasMatla && structure.ghazalRhymeRatio < 0.5) {
        mismatchPoints.push("गझलेचा मतला किंवा सम ओळींतील काफिया यमक आढळले नाही.");
      }
      if (!structure.isEvenLines && totalLines > 1) {
        mismatchPoints.push("गझलेत सहसा सम संख्येच्या ओळी (दोन ओळींचा शेर) असतात.");
      }
    } else if (meter.category === "aksharaganavrutta") {
      if (structure.isMonorhymeStanza) {
        matchPoints.push("सर्व ओळींत श्लोकासारखे सलग यमक आढळते.");
      }
    } else if (meter.category === "chhand") {
      if (meter.chhandKind === "motha_abhang") {
        if (structure.abhangRhymeRatio >= 0.5) {
          matchPoints.push("दुसऱ्या व तिसऱ्या चरणावर अभंगाचे यमक जुळते.");
        } else if (totalLines >= 4) {
          mismatchPoints.push("मोठ्या अभंगात २ऱ्या व ३ऱ्या चरणावर यमक अपेक्षित असते.");
        }
      } else if (meter.chhandKind === "ovi") {
        if (structure.oviRhymeRatio >= 0.5) {
          matchPoints.push("ओवीतील पहिल्या तीन चरणांत यमक जुळते.");
        } else if (totalLines >= 4) {
          mismatchPoints.push("ओवीच्या पहिल्या तीन चरणांत समान यमक अपेक्षित असते.");
        }
      }
    }

    if (meter.stanzaLines && (totalLines < meter.stanzaLines || totalLines % meter.stanzaLines !== 0)) {
      mismatchPoints.push(
        `या रचनेत ${toMarathiDigits(meter.stanzaLines)} ओळींचे कडवे अपेक्षित असते (सध्या ${toMarathiDigits(
          totalLines
        )} ओळी आहेत).`
      );
    }

    return {
      ruleSummary,
      matchPoints,
      mismatchPoints,
      matchedLineCount: fullMatches,
      unmatchedLineCount: totalLines - fullMatches,
      lines,
    };
  }

  /**
   * Generates Marathi explanation bullets ("इंजिनचे विचारप्रक्रिया") for a candidate meter.
   */
  function buildExplanation(evalRes, structure) {
    const {
      meter,
      exactLines,
      totalLines,
      avgMatch,
      totalYatiRespected,
      totalYati,
      aghataResolutions,
      chosenLineScans,
    } = evalRes;
    const reasons = [];

    if (meter.id === "muktachhand") {
      reasons.push(
        `सर्व ${toMarathiDigits(totalLines)} ओळींमध्ये कोणत्याही एका निश्चित अक्षरगणवृत्त, बहर किंवा मात्रावृत्ताची सातत्यपूर्ण जुळणी आढळली नाही.`
      );
      reasons.push("प्रत्येक ओळीची अक्षरसंख्या व मात्रा रचना स्वतंत्र असल्याने मुक्तछंद अधिक संभाव्य आहे.");
      return reasons;
    }

    const pctMatch = Math.round(avgMatch * 100);
    reasons.push(
      `${toMarathiDigits(totalLines)} पैकी ${toMarathiDigits(exactLines)} ओळी ${meter.name} (${meter.categoryLabel}) च्या रचनेशी थेट जुळतात (सरासरी जुळणी ${toMarathiDigits(pctMatch)}%).`
    );

    const firstScan = chosenLineScans && chosenLineScans[0] ? chosenLineScans[0].scan : null;
    if (meter.matchType === "pattern" && meter.ganaInfo) {
      const lgStr = firstScan
        ? firstScan.weights.map((w) => (w === 2 ? "गा" : "ल")).join(" ")
        : "";
      const sampleSplit = firstScan ? formatLineByGana(firstScan, meter) : "";
      reasons.push(
        `गण / आकृतीबंध: ${meter.ganaInfo}${sampleSplit ? ` — उदा. ओळ १: ${sampleSplit}` : ""}${lgStr && meter.category === "aksharaganavrutta" ? ` (${lgStr})` : ""}.`
      );
    } else if (meter.matchType === "matra" && firstScan) {
      const matrasList = chosenLineScans
        .map((c) => toMarathiDigits(c.scan.totalMatras))
        .join("–");
      reasons.push(`प्रत्येक ओळीतील मात्रा: ${matrasList} (${meter.description}).`);
    } else if (meter.ganaInfo) {
      reasons.push(`आकृतीबंध: ${meter.ganaInfo}.`);
    }

    if (totalYati > 0) {
      if (totalYatiRespected === totalYati) {
        reasons.push(
          `सर्व ${toMarathiDigits(totalYati)} यतिस्थानांवर शब्दविराम (यति) अचूक पाळला गेला आहे.`
        );
      } else if (totalYatiRespected > 0) {
        reasons.push(
          `${toMarathiDigits(totalYati)} पैकी ${toMarathiDigits(totalYatiRespected)} यतिस्थानांवर शब्दविराम जुळतो; उर्वरित ठिकाणी सौम्य यतिभंग आढळतो.`
        );
      } else {
        reasons.push("लघु–गुरु / मात्रा संख्या जुळत असली तरी यतिस्थानावर शब्द पूर्ण न झाल्याने यतिभंग आढळतो.");
      }
    } else if (meter.optionalYati && meter.optionalYati.length > 0 && meter.category === "aksharaganavrutta") {
      reasons.push(
        `या वृत्तात पादान्ते (ओळीच्या शेवटी) मुख्य विराम असून ${meter.optionalYati
          .map(toMarathiDigits)
          .join(", ")}व्या अक्षरावर यति ऐच्छिक मानली जाते.`
      );
    }

    if (meter.category === "ghazal") {
      if (structure.hasMatla && !structure.isMonorhymeStanza) {
        reasons.push("पहिले दोन चरण (मतला) यमकबद्ध व मधली ओळ वेगळी असल्याने गझल बहराला प्राधान्य दिले गेले.");
      }
      if (structure.isEvenLines && structure.ghazalRhymeRatio >= 0.5 && !structure.isMonorhymeStanza) {
        reasons.push("सम ओळींमधील काफिया–रदीफ यमकामुळे गझल रचना स्पष्ट होते.");
      }
    } else if (meter.category === "aksharaganavrutta") {
      if (structure.isMonorhymeStanza) {
        reasons.push(
          "सर्व ओळींमध्ये सलग यमक (श्लोक रचना) असून गझलेची मतला–रदीफ रचना नसल्याने गझल बहराऐवजी अक्षरगणवृत्ताला प्राधान्य दिले गेले."
        );
      } else if (!structure.hasMatla && totalLines >= 2) {
        reasons.push(
          "ओळींत गझलचा मतला नसल्याने गझल बहराऐवजी अक्षरगणवृत्ताला प्राधान्य दिले गेले."
        );
      }
    }

    if (aghataResolutions > 0) {
      reasons.push(
        `${toMarathiDigits(aghataResolutions)} ओळींमधील जोडाक्षर आघाताची संदिग्धता या वृत्तानुसार सोडवली गेली (खाली क्लिक करून तुम्ही ती बदलू शकता).`
      );
    }

    return reasons;
  }

  function prepareKavyaLines(rawText, overrides = {}) {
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

    return {
      valid: true,
      tokenizedLines,
      lineScansList,
      structure,
    };
  }

  function formatEvaluationResult(ev, prob, tokenizedLines, structure) {
    const diag = buildMeterDiagnostics(ev, tokenizedLines, structure);
    return {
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
      ruleSummary: diag.ruleSummary,
      matchPoints: diag.matchPoints,
      mismatchPoints: diag.mismatchPoints,
      matchedLineCount: diag.matchedLineCount,
      unmatchedLineCount: diag.unmatchedLineCount,
      lines: diag.lines,
    };
  }

  function normalizeTargetMeter(meterOrId) {
    if (!meterOrId) return null;
    if (typeof meterOrId === "string") {
      return VruttaDB.getMeterById(meterOrId);
    }
    const meter = { ...meterOrId };
    if (!meter.categoryLabel) {
      meter.categoryLabel = VruttaDB.CATEGORY_LABELS[meter.category] || meter.category || "गझल बहर";
    }
    if (meter.matchType === "pattern" && !meter.compiledPatterns && Array.isArray(meter.patterns)) {
      meter.compiledPatterns = meter.patterns.map((p) => VruttaDB.compilePattern(p));
    }
    return meter;
  }

  /**
   * Analyzes text directly against one specified meter or custom pattern object.
   */
  function analyzeForMeter(rawText, meterOrId, overrides = {}) {
    const meter = normalizeTargetMeter(meterOrId);
    if (!meter) {
      return {
        valid: false,
        error: "दिलेले वृत्त किंवा बहर सापडले नाही.",
      };
    }

    const prep = prepareKavyaLines(rawText, overrides);
    if (!prep.valid) return prep;

    const { tokenizedLines, lineScansList, structure } = prep;
    const ev = evaluateMeter(meter, lineScansList, structure);
    const prob = Math.min(100, Math.max(0, Math.round(ev.avgMatch * 100)));
    const result = formatEvaluationResult(ev, prob, tokenizedLines, structure);
    const totalWords = tokenizedLines.reduce((s, l) => s + l.words.length, 0);

    return {
      valid: true,
      lineCount: tokenizedLines.length,
      wordCount: totalWords,
      overrideCount: Object.keys(overrides).length,
      structure,
      meter: result,
      lines: result.lines,
    };
  }

  /**
   * Main entry point: analyzes a full Marathi kavya and returns probabilistic meter rankings
   * plus interactive line-by-line scansion.
   */
  function analyzeKavya(rawText, overrides = {}) {
    const prep = prepareKavyaLines(rawText, overrides);
    if (!prep.valid) return prep;

    const { tokenizedLines, lineScansList, structure } = prep;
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
    const ranked = pool
      .map((ev) => ({
        ev,
        prob:
          ev.meter.id === "muktachhand"
            ? Math.min(100, Math.max(0, Math.round(ev.avgScore * 100)))
            : Math.min(100, Math.max(0, Math.round(ev.avgMatch * 100))),
      }))
      .sort((a, b) => {
        if (b.prob !== a.prob) return b.prob - a.prob;
        return b.ev.avgScore - a.ev.avgScore;
      });

    const filteredRanked = ranked.filter((r) => r.prob > 50).slice(0, 5);
    const displayRanked = filteredRanked.length > 0 ? filteredRanked : ranked.slice(0, 1);
    const shownIds = new Set(displayRanked.map((r) => r.ev.meter.id));

    const nearMissRanked = evaluations
      .filter((ev) => !shownIds.has(ev.meter.id))
      .slice(0, 3)
      .map((ev) => ({
        ev,
        prob: Math.min(100, Math.max(0, Math.round(ev.avgMatch * 100))),
      }));

    const topMeters = displayRanked.map(({ ev, prob }) =>
      formatEvaluationResult(ev, prob, tokenizedLines, structure)
    );
    const nearMissMeters = nearMissRanked.map(({ ev, prob }) =>
      formatEvaluationResult(ev, prob, tokenizedLines, structure)
    );

    // Line-by-line details aligned to the #1 candidate
    const lines = topMeters[0].lines;

    const totalWords = tokenizedLines.reduce((s, l) => s + l.words.length, 0);
    const overrideCount = Object.keys(overrides).length;

    return {
      valid: true,
      lineCount: tokenizedLines.length,
      wordCount: totalWords,
      overrideCount,
      structure,
      topMeters,
      nearMissMeters,
      lines,
    };
  }

  return {
    tokenizeLine,
    analyzeKavya,
    analyzeForMeter,
  };
});
