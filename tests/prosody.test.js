"use strict";

const assert = require("node:assert/strict");
const { analyzeWord, segmentAksharas, normalizeWord } = require("../js/prosody.js");

function test(name, fn) {
  try {
    fn();
    console.log(`PASS: ${name}`);
  } catch (err) {
    console.error(`FAIL: ${name}`);
    throw err;
  }
}

test("normalizeWord trims whitespace and punctuation", () => {
  assert.equal(normalizeWord("  कविता, "), "कविता");
  assert.equal(normalizeWord("गझल। दोन"), "गझल");
  assert.equal(normalizeWord("   "), "");
});

test("unambiguous simple word: कविता", () => {
  const res = analyzeWord("कविता");
  assert.equal(res.valid, true);
  assert.deepEqual(
    res.aksharas.map((a) => a.text),
    ["क", "वि", "ता"]
  );
  assert.equal(res.candidates.length, 1);
  assert.equal(res.candidates[0].label, "निश्चित");
  assert.deepEqual(res.candidates[0].weights, [1, 1, 2]);
  assert.equal(res.candidates[0].patternLg, "ल ल गा");
  assert.equal(res.candidates[0].matraCount, 4);
});

test("word starting with conjunct has no preceding akshara: प्रणय", () => {
  const res = analyzeWord("प्रणय");
  assert.deepEqual(
    res.aksharas.map((a) => a.text),
    ["प्र", "ण", "य"]
  );
  assert.equal(res.candidates.length, 1);
  assert.deepEqual(res.candidates[0].weights, [1, 1, 1]);
});

test("word with 3-consonant conjunct: स्त्री & स्वातंत्र्य", () => {
  const stree = analyzeWord("स्त्री");
  assert.deepEqual(
    stree.aksharas.map((a) => a.text),
    ["स्त्री"]
  );
  assert.deepEqual(stree.candidates[0].weights, [2]);

  const swatantrya = analyzeWord("स्वातंत्र्य");
  assert.deepEqual(swatantrya.candidates[0].aksharas, ["स्वा", "तंत्", "र्य"]);
  // तं is already guru due to anusvara, so no ambiguity
  assert.equal(swatantrya.candidates.length, 1);
  assert.deepEqual(swatantrya.candidates[0].weights, [2, 2, 1]);
});

test("standard conjunct causes ranked āghāta candidates: सत्य", () => {
  const res = analyzeWord("सत्य");
  assert.equal(res.candidates.length, 2);
  // Rank 1: with āghāta -> सत् य (2 1)
  assert.equal(res.candidates[0].rank, 1);
  assert.equal(res.candidates[0].label, "मुख्य");
  assert.deepEqual(res.candidates[0].aksharas, ["सत्", "य"]);
  assert.deepEqual(res.candidates[0].weights, [2, 1]);
  // Rank 2: without āghāta -> स त्य (1 1)
  assert.equal(res.candidates[1].rank, 2);
  assert.deepEqual(res.candidates[1].aksharas, ["स", "त्य"]);
  assert.deepEqual(res.candidates[1].weights, [1, 1]);
});

test("soft-aspirate conjunct prefers no āghāta: तुम्ही", () => {
  const res = analyzeWord("तुम्ही");
  assert.equal(res.candidates.length, 2);
  // Rank 1: without āghāta -> तु म्ही (1 2)
  assert.deepEqual(res.candidates[0].aksharas, ["तु", "म्ही"]);
  assert.deepEqual(res.candidates[0].weights, [1, 2]);
  // Rank 2: with āghāta -> तुम् ही (2 2)
  assert.deepEqual(res.candidates[1].aksharas, ["तुम्", "ही"]);
  assert.deepEqual(res.candidates[1].weights, [2, 2]);
});

test("anusvara & visarga are guru: अंतर, दुःख", () => {
  const antar = analyzeWord("अंतर");
  assert.deepEqual(
    antar.aksharas.map((a) => a.text),
    ["अं", "त", "र"]
  );
  assert.equal(antar.candidates.length, 1);
  assert.deepEqual(antar.candidates[0].weights, [2, 1, 1]);

  const dukh = analyzeWord("दुःख");
  assert.deepEqual(
    dukh.aksharas.map((a) => a.text),
    ["दुः", "ख"]
  );
  assert.equal(dukh.candidates.length, 1);
  assert.deepEqual(dukh.candidates[0].weights, [2, 1]);
});

test("word-final halant attaches to preceding akshara and is guru: भगवान्", () => {
  const res = analyzeWord("भगवान्");
  assert.deepEqual(
    res.aksharas.map((a) => a.text),
    ["भ", "ग", "वान्"]
  );
  assert.deepEqual(res.candidates[0].weights, [1, 1, 2]);
});

test("nukta and ZWJ eyelash ra are preserved in akshara: गझल, दऱ्या, दर्‍या", () => {
  const ghazal = segmentAksharas("गज़ल");
  assert.deepEqual(
    ghazal.map((a) => a.text),
    ["ग", "ज़", "ल"]
  );

  const darya = segmentAksharas("दऱ्या");
  assert.deepEqual(
    darya.map((a) => a.text),
    ["द", "ऱ्या"]
  );

  const daryaZwj = segmentAksharas("दर्\u200Dया");
  assert.deepEqual(
    daryaZwj.map((a) => a.text),
    ["द", "र्\u200Dया"]
  );
});

test("non-Devanagari or empty input returns invalid result cleanly", () => {
  assert.equal(analyzeWord("").valid, false);
  assert.equal(analyzeWord("hello").valid, false);
});

test("every candidate includes easy Marathi per-akshara reasons", () => {
  const res = analyzeWord("कविता");
  assert.equal(res.candidates[0].reasons.length, 3);
  assert.ok(res.candidates[0].reasons[2].includes("दीर्घ"));

  const satya = analyzeWord("सत्य");
  assert.equal(satya.candidates[0].reasons.length, 2);
  assert.ok(satya.candidates[0].reasons[0].includes("आघात"));
});

console.log("All prosody tests passed.");
