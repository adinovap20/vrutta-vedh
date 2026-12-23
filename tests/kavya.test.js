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

test("vrutta-db loads all categories cleanly and passes structural integrity", () => {
  const meters = getMeters();
  assert.ok(meters.length >= 90, `Expected >=90 meters, got ${meters.length}`);
  const categories = new Set(meters.map((m) => m.category));
  assert.ok(categories.has("aksharaganavrutta"));
  assert.ok(categories.has("ghazal"));
  assert.ok(categories.has("matravrutta"));
  assert.ok(categories.has("chhand"));

  const ids = new Set();
  for (const m of meters) {
    assert.ok(m.id && !ids.has(m.id), `Duplicate or missing id: ${m.id}`);
    ids.add(m.id);
    assert.ok(m.name && m.description, `Missing name/description on ${m.id}`);

    if (m.matchType === "pattern") {
      assert.ok(Array.isArray(m.patterns) && m.patterns.length > 0, `Missing patterns on ${m.id}`);
      for (const pat of m.patterns) {
        assert.match(pat, /^[12]+$/, `Invalid pattern chars in ${m.id}: ${pat}`);
      }
      if (!m.isArdhasama && m.yati) {
        const minLen = Math.min(...m.patterns.map((p) => p.length));
        for (const y of m.yati) {
          assert.ok(y > 0 && y < minLen, `Invalid yati ${y} for ${m.id} (len ${minLen})`);
        }
      }
    }
  }
});

test("verified fixes for शिखरिणी, नववधू, चंद्रकान्त, हजज अखरब, मुजारे अखरब, आर्या", () => {
  const { getMeterById } = require("../js/vrutta-db.js");

  const shikharini = getMeterById("shikharini");
  assert.deepEqual(shikharini.yati, [6]);

  const navavadhu = getMeterById("navavadhu");
  assert.deepEqual(navavadhu.lineMatras, [16]);
  assert.deepEqual(navavadhu.yati, [10]);

  const chandrakant = getMeterById("chandrakant");
  assert.deepEqual(chandrakant.lineMatras, [26]);
  assert.deepEqual(chandrakant.yati, [8, 16]);

  const hazajAkhrab = getMeterById("hazaj_musamman_akhrab");
  assert.equal(hazajAkhrab.patterns[0], "22112222211222");
  assert.equal(hazajAkhrab.patterns[0].length, 14);

  const muzare = getMeterById("muzare_musamman_akhrab");
  assert.equal(muzare.patterns[0], "22121222212122");
  assert.equal(muzare.patterns[0].length, 14);

  const muzareMakfuf = getMeterById("muzare_musamman_akhrab_makfuf_mahzuf");
  assert.equal(muzareMakfuf.patterns[0], "22121211221212");

  const mothaAbhang = getMeterById("motha_abhang");
  assert.equal(mothaAbhang.name, "मोठा अभंग");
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
  assert.equal(res.topMeters[0].id, "bhujangaprayat");
  assert.equal(res.topMeters[0].probability, 100);
  assert.ok(res.topMeters.every((m) => m.probability > 50));
  assert.ok(res.topMeters[0].explanation.length >= 2);
});

test("identifies गझल (रमल मुसम्मन महजूफ) with matla & kafiya cues", () => {
  const ghazal = [
    "सावलीनेही मला सोडून जावे शेवटी",
    "हा असा अंधार मी कोठून आणावा तरी",
    "पावलांनी दाखवू दे वाट सारी चालता",
    "या मनाचा गाव मी कोठे वसावा तेवरी",
  ].join("\n");

  const res = analyzeKavya(ghazal);
  assert.equal(res.valid, true);
  assert.equal(res.topMeters[0].category, "ghazal");
  assert.equal(res.topMeters[0].id, "ramal_musamman_mahzuf");
  assert.equal(res.topMeters[0].probability, 100);
  assert.ok(res.topMeters.every((m) => m.probability > 50));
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
  const dindiMatch = res.topMeters.find((m) => m.id === "dindi");
  assert.equal(dindiMatch.probability, 100);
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

test("identifies आर्या (12-18-12-15 matras) and गीति (12-18-12-18 matras)", () => {
  const aarya = [
    "ती तातास म्हणे कच",
    "गुरुभक्त साधू कुलीन कार्यकर",
    "परि त्यास सोडिले जळ",
    "जळ सोडूं मजही आर्यकर",
  ].join("\n");

  const resAarya = analyzeKavya(aarya);
  assert.equal(resAarya.valid, true);
  assert.deepEqual(
    resAarya.lines.map((l) => l.totalMatras),
    [12, 18, 12, 15]
  );
  const topAarya = resAarya.topMeters.slice(0, 2).map((m) => m.id);
  assert.ok(topAarya.includes("aarya"), `Expected aarya in top 2, got ${topAarya.join(", ")}`);
  assert.equal(resAarya.topMeters.find((m) => m.id === "aarya").probability, 100);

  const geeti = [
    "सुश्लोक वामनाचा",
    "अभंगवाणी प्रसिद्ध तुकयाची",
    "ओवी ज्ञानेशाची",
    "किंवा आर्या मयूरपंतांची",
  ].join("\n");

  const resGeeti = analyzeKavya(geeti);
  assert.equal(resGeeti.valid, true);
  assert.deepEqual(
    resGeeti.lines.map((l) => l.totalMatras),
    [12, 18, 12, 18]
  );
  const topGeeti = resGeeti.topMeters.slice(0, 2).map((m) => m.id);
  assert.ok(topGeeti.includes("geeti"), `Expected geeti in top 2, got ${topGeeti.join(", ")}`);
});

test("doha does not match 100% on 12+12 मुजारे मुसम्मन अखरब lines, while real doha matches 100%", () => {
  // 221 2122 221 2122 (24 matras, but split 12+12 so matra 13 falls inside a Guru)
  const muzare = [
    "पाहून वाट सारी थांबून राहिले मी",
    "सोडून गाव सारे जाऊन बोलली ती",
  ].join("\n");

  const resMuzare = analyzeKavya(muzare);
  assert.equal(resMuzare.valid, true);
  const muzareTop = resMuzare.topMeters.find((m) => m.id === "muzare_musamman_akhrab");
  assert.ok(muzareTop && muzareTop.probability === 100, "Expected muzare_musamman_akhrab at 100%");
  const falseDoha = resMuzare.topMeters.find((m) => m.id === "doha");
  assert.equal(falseDoha, undefined, "Expected doha to be filtered out (<= 50%) on 12+12 line");

  // Real Doha: 13 + 11 matras with word break at 13
  const realDoha = [
    "ऐसी बानी बोलिये मन का आपा खोय",
    "औरन को शीतल करे आपहु शीतल होय",
  ].join("\n");
  const resDoha = analyzeKavya(realDoha);
  assert.equal(resDoha.valid, true);
  const dohaMatch = resDoha.topMeters.find((m) => m.id === "doha");
  assert.ok(dohaMatch && dohaMatch.probability === 100, "Expected real doha to match at 100%");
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

test("identifies newly added Aksharaganavruttas: देवप्रिया, कामदा, विबुधप्रिया, तनुमध्या, वैश्वदेवी, सुवदना, अपरवक्त्र", () => {
  const { getMeterById } = require("../js/vrutta-db.js");

  // Verify exact gana patterns of key newly added entries
  assert.equal(getMeterById("tanumadhya").patterns[0], "221122");
  assert.equal(getMeterById("shashivadana").patterns[0], "111122");
  assert.equal(getMeterById("kumaralalita").patterns[0], "1211122");
  assert.equal(getMeterById("samanika").patterns[0], "21212121");
  assert.equal(getMeterById("kamada").patterns[0], "2121221212");
  assert.equal(getMeterById("vaishvadevi").patterns[0], "222222122122");
  assert.equal(getMeterById("suvadana").patterns[0], "22221221111112221112");
  assert.deepEqual(getMeterById("suvadana").yati, [7, 14]);
  assert.equal(getMeterById("mattebhavikridita").patterns[0], "11221121211122212212");
  assert.deepEqual(getMeterById("mattebhavikridita").yati, [13]);
  assert.deepEqual(getMeterById("aparavaktra").patterns, ["11111121212", "111121121212"]);
  assert.deepEqual(getMeterById("malabharini").patterns, ["11211212122", "112211212122"]);

  // कामदा (र य ज ग — १० अक्षरे, १६ मात्रा)
  const kamadaPoem = [
    "घोर हा नको फार कष्टलों",
    "वारि शीघ्र संसारयातना",
    "हे दयानिधे श्रीगजानना",
  ].join("\n");
  const resKamada = analyzeKavya(kamadaPoem);
  assert.equal(resKamada.valid, true);
  assert.equal(resKamada.topMeters[0].id, "kamada");
  assert.equal(resKamada.topMeters[0].probability, 100);

  // देवप्रिया (र त म य र — १५ अक्षरे)
  const devapriyaPoem = [
    "शुक्रतारा मंदवारा चांदणे पाण्यातुनी",
    "चंद्र आहे स्वप्न वाहे धुंद या गाण्यातुनी",
  ].join("\n");
  const resDevapriya = analyzeKavya(devapriyaPoem);
  assert.equal(resDevapriya.valid, true);
  const devapriyaMatch = resDevapriya.topMeters.find((m) => m.id === "devapriya");
  assert.ok(devapriyaMatch && devapriyaMatch.probability === 100);

  // विबुधप्रिया (र स ज ज भ र — १८ अक्षरे)
  const resVibudha = analyzeKavya("दीनतारक दुःखहारक शत्रुमारक राम हा");
  assert.equal(resVibudha.valid, true);
  assert.equal(resVibudha.topMeters[0].id, "vibudhapriya");
  assert.equal(resVibudha.topMeters[0].probability, 100);
});

test("identifies newly added Matravruttas & Chhands: अंजनीगीत, परिलीना, सुखराशी, कोकिळा, उपगीति, मनहरण घनाक्षरी", () => {
  const { getMeterById } = require("../js/vrutta-db.js");

  assert.deepEqual(getMeterById("dasi").lineMatras, [24]);
  assert.deepEqual(getMeterById("suryakanta").lineMatras, [27]);
  assert.deepEqual(getMeterById("vanaharini").lineMatras, [32]);
  assert.deepEqual(getMeterById("kokila").pairedLineMatras, [26, 16]);
  assert.deepEqual(getMeterById("upagiti").charanaMatras, [12, 15, 12, 15]);
  assert.deepEqual(getMeterById("udgiti").charanaMatras, [12, 15, 12, 18]);
  assert.deepEqual(getMeterById("aryagiti").charanaMatras, [12, 20, 12, 20]);

  // अंजनीगीत (१६–१६–१६–१० मात्रा)
  const anjanigeet = [
    "जेथें हिरवळ फार विलसते",
    "लताद्रुमांची शोभा दिसते",
    "तेथें फुलपांखरूं पहा हें",
    "सुंदर बागडतें",
  ].join("\n");
  const resAnjani = analyzeKavya(anjanigeet);
  assert.equal(resAnjani.valid, true);
  assert.deepEqual(
    resAnjani.lines.map((l) => l.totalMatras),
    [16, 16, 16, 10]
  );
  assert.equal(resAnjani.topMeters[0].id, "anjanigeet");
  assert.equal(resAnjani.topMeters[0].probability, 100);

  // परिलीना (२२ मात्रा: ६ + ६ + ६ + ४)
  const parilina = [
    "कोणिकडे जादुगरिणि आज सांग धावा",
    "दडपित कां तरुणमनें चरण हा पडावा",
  ].join("\n");
  const resParilina = analyzeKavya(parilina);
  assert.equal(resParilina.valid, true);
  assert.equal(resParilina.topMeters[0].id, "parilina");
  assert.equal(resParilina.topMeters[0].probability, 100);

  // सुखराशी (२८ मात्रा: ६ + ६ + ६ + ६ + ४)
  const resSukharashi = analyzeKavya("पुसतिल जन रमणि कवण मी म्हणेन केवळ सुखराशी");
  assert.equal(resSukharashi.valid, true);
  assert.equal(resSukharashi.lines[0].totalMatras, 28);
  const sukhaMatch = resSukharashi.topMeters.find((m) => m.id === "sukharashi");
  assert.ok(sukhaMatch && sukhaMatch.probability === 100);

  // मनहरण घनाक्षरी (३१ अक्षरे: ८ + ८ + ८ + ७, शेवटी गुरु)
  const ghanakshariLine = "कमल नयन राम परम कृपाळु सदा भक्तजन रक्षण ते नित्य करितात हो";
  const resGhana = analyzeKavya(ghanakshariLine);
  assert.equal(resGhana.valid, true);
  assert.equal(resGhana.lines[0].totalAksharas, 31);
  assert.equal(resGhana.topMeters[0].id, "manaharana_ghanakshari");
  assert.equal(resGhana.topMeters[0].probability, 100);
});

test("provides detailed clickable match/unmatch diagnostics per meter, line, yati, and akshara", () => {
  // Deliberately break line 2 (wrong weight) and test diagnostics
  const poemWithMismatch = [
    "मना सज्जना भक्तिपंथेचि जावे",
    "तरी श्रीहरी पाविजे काम करि", // 12 aksharas, mismatches at positions 11 and 12
  ].join("\n");

  const res = analyzeKavya(poemWithMismatch);
  assert.equal(res.valid, true);
  assert.ok(Array.isArray(res.nearMissMeters), "Expected nearMissMeters array");
  const primary = res.topMeters[0];
  assert.ok(Array.isArray(primary.matchPoints) && primary.matchPoints.length >= 1);
  assert.ok(Array.isArray(primary.mismatchPoints));
  assert.ok(Array.isArray(primary.lines) && primary.lines.length === 2);
  assert.equal(primary.lines[0].status, "match");
  assert.notEqual(primary.lines[1].status, "match");
  assert.ok(primary.lines[1].lineMismatchReasons.length >= 1);

  // Per-akshara checks exist on pattern meters with clear Marathi explanations
  const line0 = res.lines[0];
  assert.ok(Array.isArray(line0.aksharaChecks) && line0.aksharaChecks.length === 12);
  assert.ok(line0.aksharaChecks.every((c) => c.matched && c.explanation.length > 0));
  assert.ok(line0.words.every((w) => Array.isArray(w.reasons) && w.reasons.length === w.aksharas.length));
});

console.log("All kavya tests passed.");
