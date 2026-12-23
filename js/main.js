(() => {
  "use strict";

  const form = document.getElementById("ghazal-form");
  const input = document.getElementById("ghazal-input");
  const clearBtn = document.getElementById("clear-btn");
  const liveCounts = document.getElementById("live-counts");
  const sampleChips = document.querySelectorAll(".example-chip[data-sample]");

  const outputSection = document.getElementById("output-section");
  const summaryBadge = document.getElementById("kavya-summary-badge");
  const errorBox = document.getElementById("kavya-error-box");
  const outputMessage = document.getElementById("output-message");
  const resultBox = document.getElementById("kavya-result-box");

  const kavyaMetaPill = document.getElementById("kavya-meta-pill");
  const meterList = document.getElementById("meter-list");
  const unmatchedSection = document.getElementById("unmatched-section");
  const toggleUnmatchedBtn = document.getElementById("toggle-unmatched-btn");
  const unmatchedMeterList = document.getElementById("unmatched-meter-list");
  const inspectedMeterPill = document.getElementById("inspected-meter-pill");
  const lineList = document.getElementById("line-list");
  const resetOverridesBtn = document.getElementById("reset-overrides-btn");

  const SAMPLES = {
    ghazal: [
      "सावलीनेही मला सोडून जावे शेवटी",
      "हा असा अंधार मी कोठून आणावा तरी",
      "पावलांनी दाखवू दे वाट सारी चालता",
      "या मनाचा गाव मी कोठे वसावा तेवरी",
    ].join("\n"),
    bhujangaprayat: [
      "मना सज्जना भक्तिपंथेचि जावे",
      "तरी श्रीहरी पाविजेतो स्वभावे",
      "जनी निंद्य ते सर्व सोडूनि द्यावे",
      "जनी वंद्य ते सर्व भावे करावे",
    ].join("\n"),
    dindi: [
      "आमुच्या मनात सदैव सुख राहो",
      "तुझियाच पायी हे जीवन राहो",
    ].join("\n"),
    abhang: [
      "सुंदर ते ध्यान",
      "उभे विटेवरी",
      "कर कटावरी",
      "ठेवुनिया",
    ].join("\n"),
  };

  const DEVANAGARI_DIGITS = ["०", "१", "२", "३", "४", "५", "६", "७", "८", "९"];
  let overrides = {};
  let lastResult = null;
  let selectedMeterId = null;
  const expandedMeters = new Set();
  const meterFocusSection = new Map(); // meterId -> "all" | "match" | "mismatch"
  const activeLineDetails = new Map(); // lineIndex -> { key, title, tone, bullets, wordContext?, juncContext? }
  let showUnmatchedMeters = false;

  function toMarathiDigits(num) {
    return String(num)
      .split("")
      .map((ch) => (ch >= "0" && ch <= "9" ? DEVANAGARI_DIGITS[Number(ch)] : ch))
      .join("");
  }

  function updateCounts() {
    const text = input.value;
    const trimmed = text.trim();
    if (!trimmed) {
      liveCounts.textContent = "0 ओळी · 0 शब्द";
      return;
    }

    const lines = trimmed.split(/\r?\n/).filter((line) => line.trim().length > 0).length;
    const words = trimmed.split(/\s+/).length;
    liveCounts.textContent = `${toMarathiDigits(lines)} ओळी · ${toMarathiDigits(words)} शब्द`;
  }

  function getAllRenderedMeters(res) {
    return [...(res.topMeters || []), ...(res.nearMissMeters || [])];
  }

  function getSelectedMeter(res) {
    const all = getAllRenderedMeters(res);
    return all.find((m) => m.id === selectedMeterId) || res.topMeters[0];
  }

  function createDetailGroup(title, items, kindClass) {
    const group = document.createElement("div");
    group.className = `explain-group ${kindClass}`;

    const heading = document.createElement("h4");
    heading.className = "explain-group-title";
    heading.textContent = title;
    group.appendChild(heading);

    const ul = document.createElement("ul");
    ul.className = "explain-bullets";
    for (const item of items) {
      const li = document.createElement("li");
      li.textContent = item;
      ul.appendChild(li);
    }
    group.appendChild(ul);
    return group;
  }

  function buildMeterCard(m, idx, isUnmatched) {
    const isInspected = m.id === selectedMeterId;
    const isExpanded = expandedMeters.has(m.id);
    const focus = meterFocusSection.get(m.id) || "all";

    const card = document.createElement("article");
    card.className = [
      "meter-card",
      !isUnmatched && idx === 0 ? "is-primary" : "",
      isInspected ? "is-inspected" : "",
      isExpanded ? "is-expanded" : "",
      isUnmatched ? "is-unmatched-card" : "",
    ]
      .filter(Boolean)
      .join(" ");

    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "meter-card-trigger";
    trigger.setAttribute("aria-expanded", isExpanded ? "true" : "false");
    trigger.title = "या वृत्ताचे सविस्तर स्पष्टीकरण पाहण्यासाठी क्लिक करा";

    const head = document.createElement("div");
    head.className = "meter-card-head";

    const titleWrap = document.createElement("div");
    titleWrap.className = "meter-title-wrap";

    const nameEl = document.createElement("strong");
    nameEl.className = "meter-name";
    nameEl.textContent = m.name;

    const catBadge = document.createElement("span");
    catBadge.className = "category-badge";
    catBadge.textContent = m.categoryLabel;

    titleWrap.appendChild(nameEl);
    titleWrap.appendChild(catBadge);

    const rightWrap = document.createElement("div");
    rightWrap.className = "meter-head-right";

    const probEl = document.createElement("span");
    probEl.className = !isUnmatched && idx === 0 ? "prob-badge is-primary" : "prob-badge";
    probEl.textContent = `${toMarathiDigits(m.probability)}%`;

    const chevron = document.createElement("span");
    chevron.className = "meter-chevron";
    chevron.setAttribute("aria-hidden", "true");
    chevron.textContent = isExpanded ? "▴" : "▾";

    rightWrap.appendChild(probEl);
    rightWrap.appendChild(chevron);

    head.appendChild(titleWrap);
    head.appendChild(rightWrap);

    const barTrack = document.createElement("div");
    barTrack.className = "prob-bar-track";
    const barFill = document.createElement("div");
    barFill.className = !isUnmatched && idx === 0 ? "prob-bar-fill is-primary" : "prob-bar-fill";
    barFill.style.width = `${m.probability}%`;
    barTrack.appendChild(barFill);

    const metaEl = document.createElement("p");
    metaEl.className = "meter-meta";
    metaEl.textContent = m.ganaInfo ? `${m.ganaInfo} · ${m.description}` : m.description;

    trigger.appendChild(head);
    trigger.appendChild(barTrack);
    trigger.appendChild(metaEl);

    trigger.addEventListener("click", () => {
      selectedMeterId = m.id;
      activeLineDetails.clear();
      if (expandedMeters.has(m.id)) {
        expandedMeters.delete(m.id);
      } else {
        expandedMeters.add(m.id);
        meterFocusSection.set(m.id, "all");
      }
      renderResultView();
    });

    card.appendChild(trigger);

    // Clickable match & unmatch summary pills inside every meter card
    const statusRow = document.createElement("div");
    statusRow.className = "meter-status-row";

    if (m.matchedLineCount > 0 || (m.matchPoints && m.matchPoints.length > 0)) {
      const matchPill = document.createElement("button");
      matchPill.type = "button";
      matchPill.className = "status-chip is-match";
      matchPill.textContent =
        m.id === "muktachhand"
          ? "✓ मुक्तछंद कारण पहा"
          : `✓ ${toMarathiDigits(m.matchedLineCount)}/${toMarathiDigits(m.totalLines)} ओळी जुळल्या`;
      matchPill.title = "का जुळले ते सोप्या भाषेत पाहण्यासाठी क्लिक करा";
      matchPill.addEventListener("click", () => {
        selectedMeterId = m.id;
        activeLineDetails.clear();
        if (expandedMeters.has(m.id) && meterFocusSection.get(m.id) === "match") {
          expandedMeters.delete(m.id);
        } else {
          expandedMeters.add(m.id);
          meterFocusSection.set(m.id, "match");
        }
        renderResultView();
      });
      statusRow.appendChild(matchPill);
    }

    if (m.unmatchedLineCount > 0 || (m.mismatchPoints && m.mismatchPoints.length > 0)) {
      const unmatchCount =
        m.unmatchedLineCount > 0 ? m.unmatchedLineCount : m.mismatchPoints.length;
      const mismatchPill = document.createElement("button");
      mismatchPill.type = "button";
      mismatchPill.className = "status-chip is-mismatch";
      mismatchPill.textContent =
        m.unmatchedLineCount > 0
          ? `✗ ${toMarathiDigits(unmatchCount)} ${unmatchCount === 1 ? "ओळ" : "ओळी"} न जुळलेली`
          : `✗ ${toMarathiDigits(unmatchCount)} विसंगती पहा`;
      mismatchPill.title = "कुठे व का जुळले नाही ते पाहण्यासाठी क्लिक करा";
      mismatchPill.addEventListener("click", () => {
        selectedMeterId = m.id;
        activeLineDetails.clear();
        if (expandedMeters.has(m.id) && meterFocusSection.get(m.id) === "mismatch") {
          expandedMeters.delete(m.id);
        } else {
          expandedMeters.add(m.id);
          meterFocusSection.set(m.id, "mismatch");
        }
        renderResultView();
      });
      statusRow.appendChild(mismatchPill);
    }

    if (isInspected) {
      const activeTag = document.createElement("span");
      activeTag.className = "meta-pill";
      activeTag.textContent = "खालील ओळी या वृत्तानुसार तपासल्या आहेत";
      statusRow.appendChild(activeTag);
    }

    card.appendChild(statusRow);

    if (isExpanded) {
      const drawer = document.createElement("div");
      drawer.className = "meter-explain-drawer";

      if (m.ruleSummary) {
        const ruleEl = document.createElement("p");
        ruleEl.className = "explain-rule";
        ruleEl.textContent = `नियम: ${m.ruleSummary}`;
        drawer.appendChild(ruleEl);
      }

      const showMatch = focus === "all" || focus === "match";
      const showMismatch = focus === "all" || focus === "mismatch";

      if (showMatch && m.matchPoints && m.matchPoints.length > 0) {
        drawer.appendChild(createDetailGroup("का जुळले (सकारणे)", m.matchPoints, "is-match"));
      } else if (showMatch && focus === "match") {
        drawer.appendChild(
          createDetailGroup(
            "का जुळले",
            ["या वृत्ताच्या रचनेशी थेट जुळणारे कोणतेही चरण आढळले नाहीत."],
            "is-neutral"
          )
        );
      }

      if (showMismatch && m.mismatchPoints && m.mismatchPoints.length > 0) {
        drawer.appendChild(
          createDetailGroup("कुठे जुळले नाही / त्रुटी", m.mismatchPoints, "is-mismatch")
        );
      } else if (showMismatch && focus === "mismatch") {
        drawer.appendChild(
          createDetailGroup(
            "विसंगती",
            ["कोणतीही त्रुटी नाही — सर्व ओळी या वृत्ताशी अचूक जुळतात."],
            "is-match"
          )
        );
      }

      card.appendChild(drawer);
    }

    return card;
  }

  function renderMeters(res) {
    meterList.replaceChildren();
    const visibleMeters = (res.topMeters || []).filter((m) => m.probability > 50);
    const listToShow = visibleMeters.length > 0 ? visibleMeters : res.topMeters;

    listToShow.forEach((m, idx) => {
      meterList.appendChild(buildMeterCard(m, idx, false));
    });

    const nearMiss = res.nearMissMeters || [];
    if (nearMiss.length > 0) {
      unmatchedSection.hidden = false;
      toggleUnmatchedBtn.setAttribute("aria-expanded", showUnmatchedMeters ? "true" : "false");
      toggleUnmatchedBtn.querySelector(".toggle-arrow").textContent = showUnmatchedMeters
        ? "▴"
        : "▾";
      unmatchedMeterList.hidden = !showUnmatchedMeters;
      unmatchedMeterList.replaceChildren();
      if (showUnmatchedMeters) {
        nearMiss.forEach((m, idx) => {
          unmatchedMeterList.appendChild(buildMeterCard(m, idx, true));
        });
      }
    } else {
      unmatchedSection.hidden = true;
      unmatchedMeterList.replaceChildren();
    }
  }

  function toggleLineDetail(lineIndex, detailPayload) {
    const existing = activeLineDetails.get(lineIndex);
    if (existing && existing.key === detailPayload.key) {
      activeLineDetails.delete(lineIndex);
    } else {
      activeLineDetails.set(lineIndex, detailPayload);
    }
    renderLines(getSelectedMeter(lastResult));
  }

  function renderLineDetailBox(line, detail, selectedMeter) {
    const box = document.createElement("div");
    box.className = `line-detail-box is-${detail.tone || "neutral"}`;

    const top = document.createElement("div");
    top.className = "line-detail-head";

    const titleEl = document.createElement("strong");
    titleEl.className = "line-detail-title";
    titleEl.textContent = detail.title;

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "line-detail-close";
    closeBtn.setAttribute("aria-label", "स्पष्टीकरण बंद करा");
    closeBtn.textContent = "✕";
    closeBtn.addEventListener("click", () => {
      activeLineDetails.delete(line.lineIndex);
      renderLines(selectedMeter);
    });

    top.appendChild(titleEl);
    top.appendChild(closeBtn);
    box.appendChild(top);

    if (detail.bullets && detail.bullets.length > 0) {
      const ul = document.createElement("ul");
      ul.className = "explain-bullets";
      for (const b of detail.bullets) {
        const li = document.createElement("li");
        li.textContent = b;
        ul.appendChild(li);
      }
      box.appendChild(ul);
    }

    if (detail.matchBullets && detail.matchBullets.length > 0) {
      box.appendChild(createDetailGroup("जुळलेल्या बाबी", detail.matchBullets, "is-match"));
    }

    if (detail.mismatchBullets && detail.mismatchBullets.length > 0) {
      box.appendChild(createDetailGroup("न जुळलेल्या बाबी", detail.mismatchBullets, "is-mismatch"));
    }

    if (detail.wordContext && detail.wordContext.isAmbiguous) {
      const w = detail.wordContext;
      const ambWrap = document.createElement("div");
      ambWrap.className = "amb-switch-wrap";

      const label = document.createElement("span");
      label.className = "amb-switch-label";
      label.textContent = "या शब्दाचा उच्चार पर्याय निवडा:";
      ambWrap.appendChild(label);

      const btnRow = document.createElement("div");
      btnRow.className = "amb-switch-row";
      w.candidates.forEach((cand, idx) => {
        const btn = document.createElement("button");
        btn.type = "button";
        const isCurrent = idx === w.chosenCandIdx;
        btn.className = isCurrent ? "amb-opt-btn is-active" : "amb-opt-btn";
        btn.textContent = `${cand.aksharas.join(" + ")} (${cand.patternLg})`;
        btn.addEventListener("click", () => {
          overrides[w.siteId] = idx;
          analyzeCurrent();
        });
        btnRow.appendChild(btn);
      });
      ambWrap.appendChild(btnRow);
      box.appendChild(ambWrap);
    }

    if (detail.juncContext) {
      const junc = detail.juncContext;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "amb-opt-btn";
      btn.textContent = junc.applied
        ? "पदान्त आघात काढून पहा (लघू ठेवा)"
        : "पदान्त आघात लागू करून पहा (गुरू करा)";
      btn.addEventListener("click", () => {
        overrides[junc.siteId] = !junc.applied;
        analyzeCurrent();
      });
      box.appendChild(btn);
    }

    return box;
  }

  function renderLines(selectedMeter) {
    const lines = selectedMeter.lines || [];
    inspectedMeterPill.textContent = `तपासणी: ${selectedMeter.name}`;
    lineList.replaceChildren();

    for (const line of lines) {
      const card = document.createElement("article");
      card.className = "line-card";

      const head = document.createElement("div");
      head.className = "line-card-head";

      const lineLabel = document.createElement("span");
      lineLabel.className = "line-num";
      lineLabel.textContent = `ओळ ${toMarathiDigits(line.lineIndex + 1)}`;

      const pillGroup = document.createElement("div");
      pillGroup.className = "line-pill-group";

      // Clickable line match/unmatch status pill
      const statusBtn = document.createElement("button");
      statusBtn.type = "button";
      statusBtn.className = `status-chip is-${line.status}`;
      const statusSymbol = line.status === "match" ? "✓" : line.status === "partial" ? "△" : "✗";
      statusBtn.textContent = `${statusSymbol} ${line.statusLabel} (${toMarathiDigits(
        line.matchPercent
      )}%)`;
      statusBtn.title = "या ओळीची जुळणी व त्रुटी सोप्या भाषेत पाहण्यासाठी क्लिक करा";
      statusBtn.addEventListener("click", () => {
        const bullets = [];
        if (line.expectedLabel) {
          bullets.push(
            `अपेक्षित: ${line.expectedLabel} · या ओळीत आढळलेले: ${line.actualLabel}.`
          );
        }
        toggleLineDetail(line.lineIndex, {
          key: "line-status",
          title: `ओळ ${toMarathiDigits(line.lineIndex + 1)} — ${selectedMeter.name} तपासणी`,
          tone: line.status,
          bullets,
          matchBullets: line.lineMatchReasons,
          mismatchBullets: line.lineMismatchReasons,
        });
      });
      pillGroup.appendChild(statusBtn);

      // Clickable akshara/matra count pill
      const statsBtn = document.createElement("button");
      statsBtn.type = "button";
      statsBtn.className = "meta-pill is-clickable";
      statsBtn.textContent = `${toMarathiDigits(line.totalAksharas)} अक्षरे · ${toMarathiDigits(
        line.totalMatras
      )} मात्रा`;
      statsBtn.title = "अक्षरे व मात्रा मोजमाप पाहण्यासाठी क्लिक करा";
      statsBtn.addEventListener("click", () => {
        const lgPattern = line.weights.map((w) => (w === 2 ? "गा" : "ल")).join(" ");
        toggleLineDetail(line.lineIndex, {
          key: "line-counts",
          title: `ओळ ${toMarathiDigits(line.lineIndex + 1)} — अक्षरे व मात्रा मोजणी`,
          tone: "neutral",
          bullets: [
            `या ओळीत एकूण ${toMarathiDigits(line.totalAksharas)} अक्षरे आणि ${toMarathiDigits(
              line.totalMatras
            )} मात्रा आहेत (लघू = १ मात्रा, गुरू = २ मात्रा).`,
            `ओळीचा लघु–गुरु क्रम: ${lgPattern}`,
            line.expectedLabel ? `निवडलेल्या ‘${selectedMeter.name}’ वृत्ताची अपेक्षा: ${line.expectedLabel}.` : "",
          ].filter(Boolean),
        });
      });
      pillGroup.appendChild(statsBtn);

      // Clickable yati pills (both matched & unmatched!)
      if (line.yatiChecks && line.yatiChecks.length > 0) {
        for (const yc of line.yatiChecks) {
          const yBtn = document.createElement("button");
          yBtn.type = "button";
          yBtn.className = yc.respected ? "status-chip is-match" : "status-chip is-mismatch";
          yBtn.textContent = yc.respected
            ? `यति ${toMarathiDigits(yc.position)} ✓`
            : `यतिभंग ${toMarathiDigits(yc.position)} ✗`;
          yBtn.title = "यति (विराम) तपासणीचे कारण पाहण्यासाठी क्लिक करा";
          yBtn.addEventListener("click", () => {
            toggleLineDetail(line.lineIndex, {
              key: `yati-${yc.position}`,
              title: yc.respected ? "यति पाळली गेली (✓)" : "यतिभंग आढळला (✗)",
              tone: yc.respected ? "match" : "mismatch",
              bullets: [
                yc.explanation,
                "सोपा अर्थ: यति म्हणजे कविता म्हणतानाचा नैसर्गिक थांबा. त्या जागी शब्द पूर्ण झाला तरच यति बरोबर साधते.",
              ],
            });
          });
          pillGroup.appendChild(yBtn);
        }
      }

      // Clickable avartan pill for Matra Vruttas
      if (line.avartanChecks && line.avartanChecks.length > 0) {
        const allAligned = line.avartanChecks.every((a) => a.aligned);
        const avBtn = document.createElement("button");
        avBtn.type = "button";
        avBtn.className = allAligned ? "status-chip is-match" : "status-chip is-mismatch";
        avBtn.textContent = allAligned ? "आवर्तन ✓" : "आवर्तन ✗";
        avBtn.title = "मात्रा आवर्तन (तालगट) तपासणी पाहण्यासाठी क्लिक करा";
        avBtn.addEventListener("click", () => {
          toggleLineDetail(line.lineIndex, {
            key: "avartan",
            title: allAligned ? "तालगट (आवर्तन) बरोबर (✓)" : "तालगट (आवर्तन) तुटले (✗)",
            tone: allAligned ? "match" : "mismatch",
            bullets: [
              ...line.avartanChecks.map((a) => a.explanation),
              "सोपा अर्थ: मात्रावृत्तात गटाच्या सीमेवर २ मात्रेचे गुरू अक्षर मधोमध येऊ नये; तसे झाल्यास लयीचा ताल तुटतो.",
            ],
          });
        });
        pillGroup.appendChild(avBtn);
      }

      head.appendChild(lineLabel);
      head.appendChild(pillGroup);

      const wordsRow = document.createElement("div");
      wordsRow.className = "line-words-row";

      const juncByLeftIdx = new Map(line.junctions.map((j) => [j.leftWordIdx, j]));
      let runningAkIndex = 0;

      line.words.forEach((w, wIdx) => {
        const wordStartIdx = runningAkIndex;
        const wordWrap = document.createElement("div");
        const isOverridden = overrides[w.siteId] !== undefined;
        wordWrap.className = [
          "kavya-word",
          w.isAmbiguous ? "is-ambiguous" : "",
          isOverridden ? "is-overridden" : "",
        ]
          .filter(Boolean)
          .join(" ");

        const wordTop = document.createElement("div");
        wordTop.className = "kavya-word-top";

        const wordBtn = document.createElement("button");
        wordBtn.type = "button";
        wordBtn.className = "kavya-word-btn";
        wordBtn.textContent = w.word;
        wordBtn.title = "या शब्दाचे संपूर्ण स्पष्टीकरण पाहण्यासाठी क्लिक करा";
        wordBtn.addEventListener("click", () => {
          const bullets = [];
          w.aksharas.forEach((ak, aIdx) => {
            const globalIdx = wordStartIdx + aIdx;
            const check = line.aksharaChecks ? line.aksharaChecks[globalIdx] : null;
            const reason =
              (w.reasons && w.reasons[aIdx]) ||
              (w.weights[aIdx] === 2 ? "दीर्घ उच्चार असल्याने गुरू (गा)." : "ह्रस्व उच्चार असल्याने लघू (ल).");
            const checkNote = check ? ` — ${check.explanation}` : "";
            bullets.push(`‘${ak}’: ${reason}${checkNote}`);
          });
          const hasMismatch =
            line.aksharaChecks &&
            w.aksharas.some((_, aIdx) => {
              const c = line.aksharaChecks[wordStartIdx + aIdx];
              return c && !c.matched;
            });
          toggleLineDetail(line.lineIndex, {
            key: `word-${wIdx}`,
            title: `शब्द ‘${w.word}’ — अक्षर व वृत्त स्पष्टीकरण`,
            tone: hasMismatch ? "mismatch" : line.aksharaChecks ? "match" : "neutral",
            bullets,
            wordContext: w,
          });
        });
        wordTop.appendChild(wordBtn);

        if (w.isAmbiguous) {
          const toggleBtn = document.createElement("button");
          toggleBtn.type = "button";
          toggleBtn.className = "ambiguity-toggle-btn";
          toggleBtn.textContent = "⇄";
          toggleBtn.title = "उच्चार / आघात पर्याय बदलण्यासाठी क्लिक करा";
          toggleBtn.addEventListener("click", () => {
            const current =
              overrides[w.siteId] !== undefined ? overrides[w.siteId] : w.chosenCandIdx;
            overrides[w.siteId] = (current + 1) % w.candidateCount;
            analyzeCurrent();
          });
          wordTop.appendChild(toggleBtn);
        }

        const akRow = document.createElement("div");
        akRow.className = "kavya-ak-row";

        w.aksharas.forEach((ak, aIdx) => {
          const globalIdx = wordStartIdx + aIdx;
          const isGuru = w.weights[aIdx] === 2;
          const check = line.aksharaChecks ? line.aksharaChecks[globalIdx] : null;
          const akReason =
            (w.reasons && w.reasons[aIdx]) ||
            (isGuru ? "गुरू (गा = २ मात्रा)." : "लघू (ल = १ मात्रा).");

          const chip = document.createElement("button");
          chip.type = "button";
          const matchClass = check
            ? check.matched
              ? "is-ak-match"
              : "is-ak-mismatch"
            : "";
          chip.className = [
            "mini-ak",
            "is-clickable",
            isGuru ? "is-guru" : "is-laghu",
            matchClass,
          ]
            .filter(Boolean)
            .join(" ");

          const mark = check ? (check.matched ? " ✓" : " ✗") : "";
          chip.textContent = `${ak} (${isGuru ? "गा" : "ल"}${mark})`;
          chip.title = "या अक्षराचे स्पष्टीकरण पाहण्यासाठी क्लिक करा";
          chip.addEventListener("click", () => {
            const bullets = [
              `मात्रा कारण: ‘${ak}’ हे अक्षर ${akReason}`,
            ];
            if (check) {
              bullets.push(`वृत्त जुळणी (${selectedMeter.name}): ${check.explanation}`);
            } else {
              bullets.push(
                `टीप: ‘${selectedMeter.name}’ मध्ये अक्षरांचा निश्चित लघु–गुरु क्रम नसून एकूण मात्रा किंवा अक्षरसंख्या पाहिली जाते.`
              );
            }
            toggleLineDetail(line.lineIndex, {
              key: `ak-${globalIdx}`,
              title: `अक्षर ‘${ak}’ (${toMarathiDigits(globalIdx + 1)}वे स्थान)`,
              tone: check ? (check.matched ? "match" : "mismatch") : "neutral",
              bullets,
              wordContext: w.isAmbiguous ? w : null,
            });
          });
          akRow.appendChild(chip);
        });

        runningAkIndex += w.aksharas.length;

        wordWrap.appendChild(wordTop);
        wordWrap.appendChild(akRow);
        wordsRow.appendChild(wordWrap);

        // Render cross-word āghāta junction pill (clickable to explain & toggle!)
        const junc = juncByLeftIdx.get(wIdx);
        if (junc) {
          const jBtn = document.createElement("button");
          jBtn.type = "button";
          const jOverridden = overrides[junc.siteId] !== undefined;
          jBtn.className = [
            "junc-pill",
            junc.applied ? "is-applied" : "",
            jOverridden ? "is-overridden" : "",
          ]
            .filter(Boolean)
            .join(" ");
          jBtn.title = "पदान्त आघात स्पष्टीकरण व बदलण्यासाठी क्लिक करा";
          jBtn.textContent = junc.applied ? "आघात ✓" : "आघात ?";
          jBtn.addEventListener("click", () => {
            toggleLineDetail(line.lineIndex, {
              key: `junc-${junc.siteId}`,
              title: `पदान्त आघात: ‘${junc.leftWord}’ + ‘${junc.rightWord}’`,
              tone: junc.applied ? "match" : "neutral",
              bullets: [
                junc.applied
                  ? `‘${junc.rightWord}’ च्या सुरुवातीस जोडाक्षर असल्यामुळे ‘${junc.leftWord}’ च्या शेवटच्या लघू अक्षरावर पदान्त आघात धरून ते गुरू (गा = २ मात्रा) मानले आहे.`
                  : `‘${junc.rightWord}’ च्या सुरुवातीस जोडाक्षर असले तरी दोन शब्दांत पदान्त आघात मानलेला नाही — म्हणून ‘${junc.leftWord}’ चा शेवट लघू (ल = १ मात्रा) राहतो.`,
                "मराठीत दोन वेगवेगळ्या शब्दांदरम्यान आघात होणे दुर्मिळ असते, पण काही वृत्तांत कवी अशी सवलत घेतात.",
              ],
              juncContext: junc,
            });
          });
          wordsRow.appendChild(jBtn);
        }
      });

      card.appendChild(head);
      card.appendChild(wordsRow);

      const activeDetail = activeLineDetails.get(line.lineIndex);
      if (activeDetail) {
        card.appendChild(renderLineDetailBox(line, activeDetail, selectedMeter));
      }

      if (line.aghataNotes.length > 0) {
        const noteEl = document.createElement("p");
        noteEl.className = "line-note";
        noteEl.textContent = line.aghataNotes.join(" · ");
        card.appendChild(noteEl);
      }

      lineList.appendChild(card);
    }
  }

  function renderResultView() {
    if (!lastResult || !lastResult.valid) return;
    const primary = lastResult.topMeters[0];
    const selectedMeter = getSelectedMeter(lastResult);
    selectedMeterId = selectedMeter.id;

    summaryBadge.textContent = `${primary.name} (${toMarathiDigits(primary.probability)}%)`;
    kavyaMetaPill.textContent = `${toMarathiDigits(lastResult.lineCount)} ओळी · ${toMarathiDigits(
      lastResult.wordCount
    )} शब्द`;
    resetOverridesBtn.hidden = lastResult.overrideCount === 0;

    renderMeters(lastResult);
    renderLines(selectedMeter);
  }

  function analyzeCurrent() {
    const res = window.VruttaKavya.analyzeKavya(input.value, overrides);
    outputSection.hidden = false;

    if (!res.valid) {
      lastResult = null;
      summaryBadge.textContent = "अपूर्ण";
      outputMessage.textContent = res.error;
      errorBox.hidden = false;
      resultBox.hidden = true;
      return;
    }

    errorBox.hidden = true;
    resultBox.hidden = false;
    lastResult = res;

    const allMeters = getAllRenderedMeters(res);
    if (!selectedMeterId || !allMeters.some((m) => m.id === selectedMeterId)) {
      selectedMeterId = res.topMeters[0].id;
    }
    activeLineDetails.clear();
    renderResultView();
  }

  summaryBadge.addEventListener("click", () => {
    if (!lastResult || !lastResult.valid) return;
    const primary = lastResult.topMeters[0];
    selectedMeterId = primary.id;
    expandedMeters.add(primary.id);
    meterFocusSection.set(primary.id, "all");
    renderResultView();
    meterList.scrollIntoView({ behavior: "smooth", block: "nearest" });
  });

  toggleUnmatchedBtn.addEventListener("click", () => {
    showUnmatchedMeters = !showUnmatchedMeters;
    renderResultView();
  });

  input.addEventListener("input", () => {
    overrides = {};
    selectedMeterId = null;
    expandedMeters.clear();
    activeLineDetails.clear();
    updateCounts();
  });

  input.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      analyzeCurrent();
    }
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    analyzeCurrent();
  });

  clearBtn.addEventListener("click", () => {
    input.value = "";
    overrides = {};
    lastResult = null;
    selectedMeterId = null;
    expandedMeters.clear();
    activeLineDetails.clear();
    outputMessage.textContent = "";
    outputSection.hidden = true;
    updateCounts();
    input.focus();
  });

  resetOverridesBtn.addEventListener("click", () => {
    overrides = {};
    analyzeCurrent();
  });

  for (const chip of sampleChips) {
    chip.addEventListener("click", () => {
      const key = chip.dataset.sample;
      if (SAMPLES[key]) {
        input.value = SAMPLES[key];
        overrides = {};
        selectedMeterId = null;
        expandedMeters.clear();
        activeLineDetails.clear();
        updateCounts();
        analyzeCurrent();
      }
    });
  }
})();
