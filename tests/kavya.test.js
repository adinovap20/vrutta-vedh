"use strict";

const assert = require("node:assert/strict");
const { analyzeKavya } = require("../js/kavya.js");
const { getMeters } = require("../js/vrutta-db.js");

function test(name, fn) {
  try {
    fn();
    console.log(`PASS: ${name}`);
  } catch (err) {
    console.error(`FAIL: ${name}`);
    throw err;
  }
}

test("vrutta-db loads all categories cleanly", () => {
  const meters = getMeters();
  assert.ok(meters.length >= 40, `Expected >=40 meters, got ${meters.length}`);
  const categories = new Set(meters.map((m) => m.category));
  assert.ok(categories.has("aksharaganavrutta"));
  assert.ok(categories.has("ghazal"));
  assert.ok(categories.has("matravrutta"));
  assert.ok(categories.has("chhand"));
});

test("identifies भुजंगप्रयात (Aksharaganavrutta) with high probability and yati", () => {
  const poem = [
    "मना सज्जना भक्तिपंथेचि जावे",
    "तरी श्रीहरी पाविजेतो स्वभावे",
    "जनी निंद्य ते सर्व सोडूनि द्यावे",
    "जनी वंद्य ते सर्व भावे करावे",
  ].join("\n");

  const res = analyzeKavya(poem);
  assert.equal(res.valid, true);
  assert.equal(res.lineCount, 4);
  const topNames = res.topMeters.slice(0, 2).map((m) => m.id);
  assert.ok(
    topNames.includes("bhujangaprayat"),
    `Expected bhujangaprayat in top 2, got ${topNames.join(", ")}`
  );
  assert.ok(res.topMeters[0].explanation.length >= 2);
});

test("identifies गझल (रमल मुसम्मन मखबून) with matla & kafiya cues", () => {
  const ghazal = [
    "सावलीनेही मला सोडून जावे शेवटी",
    "हा असा अंधार मी कोठून आणावा तरी",
    "पावलांनी वाट ही चुकवून नेली दूरवर",
    "या मनाचा गाव मी कोठे वसावा वाटेवरी",
  ].join("\n");

  const res = analyzeKavya(ghazal);
  assert.equal(res.valid, true);
  assert.equal(res.topMeters[0].category, "ghazal");
  assert.ok(res.topMeters[0].probability >= 30);
});

test("identifies दिंडी (Matra Vrutta: 19 matras)", () => {
  const dindi = [
    "आमुच्या मनात सदैव सुख राहो",
    "तुझियाच पायी हे जीवन राहो",
  ].join("\n");

  const res = analyzeKavya(dindi);
  assert.equal(res.valid, true);
  assert.equal(res.lines[0].totalMatras, 19);
  assert.equal(res.lines[1].totalMatras, 19);
  const topIds = res.topMeters.slice(0, 2).map((m) => m.id);
  assert.ok(topIds.includes("dindi"), `Expected dindi in top 2, got ${topIds.join(", ")}`);
});

test("identifies अभंग (Chhand)", () => {
  const abhang = [
    "सुंदर ते ध्यान",
    "उभे विटेवरी",
    "कर कटावरी",
    "ठेवुनिया",
  ].join("\n");

  const res = analyzeKavya(abhang);
  assert.equal(res.valid, true);
  const topIds = res.topMeters.slice(0, 2).map((m) => m.id);
  assert.ok(
    topIds.includes("motha_abhang"),
    `Expected motha_abhang in top 2, got ${topIds.join(", ")}`
  );
});

test("identifies मुक्तछंद when lines have irregular prosody", () => {
  const freeVerse = [
    "आज पाऊस खूपच पडतो आहे बाहेर",
    "खिडकीतून दिसणारे झाड",
    "शांतपणे वाऱ्यावर डोलते आणि मन भूतकाळात जाते",
  ].join("\n");

  const res = analyzeKavya(freeVerse);
  assert.equal(res.valid, true);
  assert.equal(res.topMeters[0].id, "muktachhand");
});

test("cross-word āghāta junction is detected and manual override updates matras", () => {
  // 'तव' ends in laghu 'व'; 'प्रेम' starts with conjunct 'प्रे'
  const line = "तव प्रेम मला कळले";
  const autoRes = analyzeKavya(line);
  assert.equal(autoRes.valid, true);
  assert.ok(autoRes.lines[0].junctions.length >= 1, "Expected cross-word junction");

  const jSite = autoRes.lines[0].junctions[0];
  const baseMatras = autoRes.lines[0].totalMatras;

  // Force cross-word āghāta ON
  const forcedOn = analyzeKavya(line, { [jSite.siteId]: true });
  assert.equal(forcedOn.lines[0].totalMatras, baseMatras + (jSite.applied ? 0 : 1));
  assert.equal(forcedOn.overrideCount, 1);

  // Force intra-word ambiguity override on 'सत्य'
  const satyaLine = "सत्य हेच सुंदर आहे";
  const satyaAuto = analyzeKavya(satyaLine);
  const satyaWord = satyaAuto.lines[0].words[0];
  assert.equal(satyaWord.isAmbiguous, true);
  const satyaAlt = analyzeKavya(satyaLine, { [satyaWord.siteId]: 1 });
  assert.deepEqual(satyaAlt.lines[0].words[0].weights, [1, 1]);
});

test("performance: 20-line poem with ambiguities analyzes in under 100ms", () => {
  const fourLines = [
    "मना सज्जना भक्तिपंथेचि जावे",
    "तरी श्रीहरी पाविजेतो स्वभावे",
    "जनी निंद्य ते सर्व सोडूनि द्यावे",
    "जनी वंद्य ते सर्व भावे करावे",
  ];
  const twentyLines = Array.from({ length: 5 }, () => fourLines).flat().join("\n");

  const start = performance.now();
  const res = analyzeKavya(twentyLines);
  const elapsed = performance.now() - start;

  assert.equal(res.valid, true);
  assert.equal(res.lineCount, 20);
  assert.ok(elapsed < 100, `Expected < 100ms, took ${elapsed.toFixed(2)}ms`);
  console.log(`  (20-line benchmark: ${elapsed.toFixed(2)} ms)`);
});

console.log("All kavya tests passed.");
