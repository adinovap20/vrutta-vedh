"use strict";

const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const path = require("node:path");

const {
  listBahars,
  getBaharGuide,
  analyzeWords,
  checkQafiyaRadif,
  checkMisra,
  validateGhazal,
} = require("../mcp/ghazal-engine.js");

function test(name, fn) {
  try {
    fn();
    console.log(`PASS: ${name}`);
  } catch (err) {
    console.error(`FAIL: ${name}`);
    throw err;
  }
}

async function asyncTest(name, fn) {
  try {
    await fn();
    console.log(`PASS: ${name}`);
  } catch (err) {
    console.error(`FAIL: ${name}`);
    throw err;
  }
}

test("listBahars returns 38 ghazal bahars and supports filtering", () => {
  const all = listBahars();
  assert.equal(all.count, 38);

  const popular = listBahars({ popular_only: true });
  assert.ok(popular.count >= 10 && popular.count <= 15);
  assert.ok(popular.bahars.every((b) => b.popular));

  const len15 = listBahars({ akshara_count: 15 });
  assert.ok(len15.bahars.some((b) => b.id === "ramal_musamman_mahzuf"));

  const ramal = listBahars({ query: "रमल" });
  assert.ok(ramal.count >= 5);

  const withAll = listBahars({ include_all_meters: true });
  assert.ok(withAll.count >= 150);
});

test("getBaharGuide resolves by ID, Marathi name, and custom pattern", () => {
  const byId = getBaharGuide("ramal_musamman_mahzuf");
  assert.equal(byId.found, true);
  assert.equal(byId.variants[0].aksharaCount, 15);
  assert.equal(byId.variants[0].slots.length, 15);
  assert.equal(byId.variants[0].slots[0].weight, 2);

  const byName = getBaharGuide("हजज मुसम्मन सालिम");
  assert.equal(byName.found, true);
  assert.equal(byName.id, "hazaj_musamman_salim");

  const byPattern = getBaharGuide("गालगागा गालगागा गालगागा गालगा");
  assert.equal(byPattern.found, true);
  assert.equal(byPattern.variants[0].patternNumbers, "212221222122212");
});

test("analyzeWords returns accurate weights and āghāta candidates", () => {
  const res = analyzeWords("सावली सत्य तुम्ही");
  assert.equal(res.valid, true);
  assert.equal(res.count, 3);
  assert.deepEqual(res.words[0].primaryWeights, [2, 1, 2]);
  assert.equal(res.words[1].isAmbiguous, true);
  assert.deepEqual(res.words[1].primaryWeights, [2, 1]);
  assert.deepEqual(res.words[2].primaryWeights, [1, 2]);
});

test("checkQafiyaRadif validates rhyme, duplicates, and bahar tail compatibility", () => {
  // 'रात', 'बात', 'वात' -> गा ल (2 1) + 'आता' (2 2) = 2 1 2 2? Wait: रा(2) त(1) आ(2) ता(2) = 2122!
  // Let's test against ramal_musamman_salim (... 2122)
  const good = checkQafiyaRadif({
    qafiyas: ["रात", "बात", "वात", "हात"],
    radif: "आता",
    bahar: "ramal_musamman_salim",
  });
  assert.equal(good.valid, true);
  assert.equal(good.commonTailPatternNumbers, "2122");
  assert.equal(good.baharCompatibility.compatible, true);
  assert.equal(good.baharCompatibility.matchingVariants[0].remainingPrefixAksharas, 12);

  // Non-rhyming qafiya
  const nonRhyme = checkQafiyaRadif({
    qafiyas: ["रात", "मन"],
    radif: "आता",
  });
  assert.equal(nonRhyme.valid, false);
  assert.ok(nonRhyme.errors.some((e) => e.includes("does not rhyme")));

  // Duplicate qafiya & weak vowel-only warning
  const weakAndDup = checkQafiyaRadif({
    qafiyas: ["नदी", "कधी", "नदी"],
    radif: "",
  });
  assert.equal(weakAndDup.valid, true);
  assert.ok(weakAndDup.warnings.some((w) => w.includes("Weak vowel-only")));
  assert.ok(weakAndDup.warnings.some((w) => w.includes("Duplicate qafiya")));

  // Incompatible bahar tail
  const badTail = checkQafiyaRadif({
    qafiyas: ["रात", "बात"],
    radif: "आता",
    bahar: "ramal_musamman_mahzuf", // ends in 212, not 2122
  });
  assert.equal(badTail.valid, false);
  assert.equal(badTail.baharCompatibility.compatible, false);
});

test("checkMisra pinpoints exact slot mismatches and yati breaks", () => {
  // Valid ramal_musamman_mahzuf line (15 aksharas: 2122 2122 2122 212)
  const ok = checkMisra({
    line: "सावलीनेही मला सोडून जावे शेवटी",
    bahar: "ramal_musamman_mahzuf",
    line_role: "matla_1",
  });
  assert.equal(ok.valid, true);
  assert.equal(ok.exactMatch, true);
  assert.equal(ok.slotDiffs.length, 0);

  // Deliberately break position 1 (सा -> स)
  const broken = checkMisra({
    line: "सवलीनेही मला सोडून जावे शेवटी",
    bahar: "ramal_musamman_mahzuf",
  });
  assert.equal(broken.valid, false);
  assert.equal(broken.matched, false);
  assert.ok(broken.slotDiffs.some((d) => d.position === 1 && d.akshara === "स"));

  // Yati violation on muzare_musamman_akhrab (2212122 2212122, mandatory yati at 7)
  // Good line: पाहून वाट सारी थांबून राहिले मी -> पा(1) हू(2) न(3) वा(4) ट(5) सा(6) री(7) | थां(8)...
  const yatiOk = checkMisra({
    line: "पाहून वाट सारी थांबून राहिले मी",
    bahar: "muzare_musamman_akhrab",
  });
  assert.equal(yatiOk.valid, true);
  assert.equal(yatiOk.yatiBreaks.length, 0);

  // Break yati at 7 by putting a word spanning positions 7-8
  const yatiBroken = checkMisra({
    line: "पाहून वाट सा रीथां बून राहिले मी",
    bahar: "muzare_musamman_akhrab",
  });
  assert.equal(yatiBroken.valid, false);
  assert.ok(yatiBroken.yatiBreaks.length >= 1);
  assert.equal(yatiBroken.yatiBreaks[0].position, 7);
});

test("validateGhazal verifies full ghazal meter + structure and catches common AI errors", () => {
  // Construct a clean 2-sher (4-line) ghazal in ramal_musamman_mahzuf (2122 2122 2122 212)
  // Qafiyas: वेडा(22), पेडा(22)? Wait: end needs 212: जावे मला (2 2 1 2) -> गा वे म ला = 2212? No, ज(2) वे(2) = जावे(22), गावे(22), म ला(12) -> qafiya + radif = जावे मला (2212) / गावे मला (2212) / यावे मला (2212)
  // Wait: let's check prefixes (11 aksharas: 2122 2122 212):
  // ओळ 1 (matla_1): सावलीने आज थोडे थांबुनी जावे मला -> सा(2) व(1) ली(2) ने(2) | आ(2) ज(1) थो(2) डे(2) | थां(2) बु(1) नी(2) | जा(2) वे(2) म(1) ला(2)? Wait: जा(2)वे(2)म(1)ला(2) ends in 2212, while ramal_musamman_mahzuf ends in 2122212!
  // Let's check: last 4 weights of ramal_musamman_mahzuf (2122 2122 2122 212) are 2 2 1 2! YES!
  // Wait: 2122 2122 212 2212 -> 2122 | 2122 | 2122 | 212 !!
  // Look: prefix 11 weights = 2122 2122 212 ("सावलीने आज थोडे थांबुनी" = 2122 2122 212 -> ११ अक्षरे!), plus जावे मला (2212) = 2122 2122 2122 212 !!
  const validGhazalText = [
    "सावलीने आज थोडे थांबुनी जावे मला",
    "एक गाणे पावसाचे गुंगुनी गावे मला",
    "वाट आता दाखवावी या मनाला तू जरा",
    "चांदणे ते वाहणारे घेउनी यावे मला",
  ].join("\n");

  const validRes = validateGhazal({
    ghazal: validGhazalText,
    bahar: "ramal_musamman_mahzuf",
    radif: "मला",
  });
  assert.equal(validRes.valid, true, `Unexpected errors: ${validRes.errors.join("; ")}`);
  assert.equal(validRes.structureAudit.matlaValid, true);
  assert.equal(validRes.structureAudit.detectedRadif, "मला");
  assert.equal(validRes.meterAudit.exactLines, 4);

  // Auto-detect bahar & radif without hints
  const autoRes = validateGhazal({ ghazal: validGhazalText });
  assert.equal(autoRes.valid, true);
  assert.equal(autoRes.bahar.id, "ramal_musamman_mahzuf");
  assert.equal(autoRes.structureAudit.detectedRadif, "मला");

  // Broken ghazal: odd line 3 accidentally uses radif "मला" + duplicate qafiya "जावे" + wrong meter on line 4
  const badGhazal = [
    "सावलीने आज थोडे थांबुनी जावे मला",
    "एक गाणे पावसाचे गुंगुनी गावे मला",
    "वाट पाहूनच माझे लोपले नाते मला",
    "आणि मी बसलो आता जावे मला",
  ].join("\n");

  const badRes = validateGhazal({
    ghazal: badGhazal,
    bahar: "ramal_musamman_mahzuf",
    radif: "मला",
  });
  assert.equal(badRes.valid, false);
  assert.ok(badRes.structureAudit.oddLineWarnings.length === 1);
  assert.ok(badRes.warnings.some((w) => w.includes("repeats line 1")));
  assert.ok(badRes.errors.some((e) => e.includes("Line 4")));

  // Maqta takhallus check
  const maqtaMissing = validateGhazal({
    ghazal: validGhazalText,
    bahar: "ramal_musamman_mahzuf",
    takhallus: "सूरज",
  });
  assert.equal(maqtaMissing.valid, true);
  assert.equal(maqtaMissing.structureAudit.maqtaCheck.foundInMaqta, false);
  assert.ok(maqtaMissing.warnings.some((w) => w.includes("Takhallus")));

  // Ghair-muraddaf (no radif) ghazal check
  const noRadifExact = [
    "सावलीने आज थोडे रंगवावे हीच आशा",
    "पावलांनी गाव माझा शोधतांना ही निराशा",
  ].join("\n");
  const noRadifRes = validateGhazal({
    ghazal: noRadifExact,
    bahar: "ramal_musamman_salim",
    radif: "",
  });
  assert.equal(noRadifRes.valid, true, `Unexpected errors: ${noRadifRes.errors.join("; ")}`);
  assert.equal(noRadifRes.structureAudit.isGhairMuraddaf, true);
  assert.equal(noRadifRes.structureAudit.matlaValid, true);
  assert.equal(noRadifRes.structureAudit.qafiyas[0].qafiya, "आशा");
  assert.equal(noRadifRes.structureAudit.qafiyas[1].qafiya, "निराशा");
});

async function runMcpIntegrationTest() {
  await asyncTest("MCP stdio server handles initialize, tools, resources, prompts, and errors", async () => {
    const serverPath = path.resolve(__dirname, "../mcp/server.js");
    const child = spawn(process.execPath, [serverPath], {
      stdio: ["pipe", "pipe", "pipe"],
    });

    let stdoutBuffer = "";
    const responses = new Map();
    const waiters = new Map();

    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      stdoutBuffer += chunk;
      let idx = stdoutBuffer.indexOf("\n");
      while (idx !== -1) {
        const line = stdoutBuffer.slice(0, idx).trim();
        stdoutBuffer = stdoutBuffer.slice(idx + 1);
        if (line) {
          const msg = JSON.parse(line);
          if (msg.id !== undefined && msg.id !== null) {
            responses.set(msg.id, msg);
            if (waiters.has(msg.id)) {
              waiters.get(msg.id)(msg);
              waiters.delete(msg.id);
            }
          } else {
            responses.set("parse_error", msg);
            if (waiters.has("parse_error")) {
              waiters.get("parse_error")(msg);
              waiters.delete("parse_error");
            }
          }
        }
        idx = stdoutBuffer.indexOf("\n");
      }
    });

    function rpc(id, method, params) {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`Timeout waiting for ${method}`)), 3000);
        waiters.set(id, (msg) => {
          clearTimeout(timer);
          resolve(msg);
        });
        child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
      });
    }

    try {
      // 1. Initialize
      const initRes = await rpc(1, "initialize", {
        protocolVersion: "2025-03-26",
        capabilities: {},
        clientInfo: { name: "test-client", version: "1.0.0" },
      });
      assert.equal(initRes.result.protocolVersion, "2025-03-26");
      assert.equal(initRes.result.serverInfo.name, "vrutta-vedh-ghazal-mcp");
      assert.ok(initRes.result.instructions.includes("check_misra"));

      // Notification (no response expected)
      child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`);

      // 2. Ping
      const pingRes = await rpc(2, "ping", {});
      assert.deepEqual(pingRes.result, {});

      // 3. Tools list + call
      const toolsList = await rpc(3, "tools/list", {});
      assert.equal(toolsList.result.tools.length, 6);

      const guideCall = await rpc(4, "tools/call", {
        name: "get_bahar_guide",
        arguments: { bahar: "ramal_musamman_mahzuf" },
      });
      const guidePayload = JSON.parse(guideCall.result.content[0].text);
      assert.equal(guidePayload.found, true);
      assert.equal(guidePayload.id, "ramal_musamman_mahzuf");

      const validateCall = await rpc(41, "tools/call", {
        name: "validate_ghazal",
        arguments: {
          ghazal: [
            "सावलीने आज थोडे थांबुनी जावे मला",
            "एक गाणे पावसाचे गुंगुनी गावे मला",
          ].join("\n"),
        },
      });
      const validatePayload = JSON.parse(validateCall.result.content[0].text);
      assert.equal(validatePayload.valid, true);
      assert.equal(validatePayload.bahar.id, "ramal_musamman_mahzuf");

      // 4. Resources list + read
      const resList = await rpc(5, "resources/list", {});
      assert.equal(resList.result.resources.length, 2);

      const rulesRead = await rpc(6, "resources/read", { uri: "ghazal://guide/rules" });
      assert.ok(rulesRead.result.contents[0].text.includes("काफिया"));

      // 5. Prompts list + get
      const promptsList = await rpc(7, "prompts/list", {});
      assert.equal(promptsList.result.prompts.length, 2);

      const promptGet = await rpc(8, "prompts/get", {
        name: "write-marathi-ghazal",
        arguments: { topic: "पाऊस", shers: "4" },
      });
      assert.ok(promptGet.result.messages[0].content.text.includes("पाऊस"));

      // 6. Unknown method error (-32601)
      const unknownMethod = await rpc(9, "nonexistent/method", {});
      assert.equal(unknownMethod.error.code, -32601);
    } finally {
      child.stdin.end();
      child.kill();
    }
  });

  console.log("All MCP tests passed.");
}

runMcpIntegrationTest().catch((err) => {
  console.error(err);
  process.exit(1);
});
