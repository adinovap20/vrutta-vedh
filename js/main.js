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
  const explanationList = document.getElementById("explanation-list");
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

  function renderMeters(topMeters) {
    meterList.replaceChildren();
    const visibleMeters = topMeters.filter((m) => m.probability > 50);
    if (visibleMeters.length === 0) {
      const emptyEl = document.createElement("p");
      emptyEl.className = "output-message";
      emptyEl.textContent = "५०% पेक्षा अधिक जुळणी असलेले वृत्त किंवा बहर आढळले नाही.";
      meterList.appendChild(emptyEl);
      return;
    }
    visibleMeters.forEach((m, idx) => {
      const card = document.createElement("article");
      card.className = idx === 0 ? "meter-card is-primary" : "meter-card";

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

      const probEl = document.createElement("span");
      probEl.className = idx === 0 ? "prob-badge is-primary" : "prob-badge";
      probEl.textContent = `${toMarathiDigits(m.probability)}%`;

      head.appendChild(titleWrap);
      head.appendChild(probEl);

      const barTrack = document.createElement("div");
      barTrack.className = "prob-bar-track";
      const barFill = document.createElement("div");
      barFill.className = idx === 0 ? "prob-bar-fill is-primary" : "prob-bar-fill";
      barFill.style.width = `${m.probability}%`;
      barTrack.appendChild(barFill);

      const metaEl = document.createElement("p");
      metaEl.className = "meter-meta";
      metaEl.textContent = m.ganaInfo ? `${m.ganaInfo} · ${m.description}` : m.description;

      card.appendChild(head);
      card.appendChild(barTrack);
      card.appendChild(metaEl);
      meterList.appendChild(card);
    });
  }

  function renderExplanation(primaryMeter) {
    explanationList.replaceChildren();
    for (const reason of primaryMeter.explanation) {
      const li = document.createElement("li");
      li.textContent = reason;
      explanationList.appendChild(li);
    }
  }

  function renderLines(lines) {
    lineList.replaceChildren();

    for (const line of lines) {
      const card = document.createElement("article");
      card.className = "line-card";

      const head = document.createElement("div");
      head.className = "line-card-head";

      const lineLabel = document.createElement("span");
      lineLabel.className = "line-num";
      lineLabel.textContent = `ओळ ${toMarathiDigits(line.lineIndex + 1)}`;

      const stats = document.createElement("span");
      stats.className = "meta-pill";
      stats.textContent = `${toMarathiDigits(line.totalAksharas)} अक्षरे · ${toMarathiDigits(
        line.totalMatras
      )} मात्रा · जुळणी ${toMarathiDigits(line.matchPercent)}%`;

      head.appendChild(lineLabel);
      head.appendChild(stats);

      const wordsRow = document.createElement("div");
      wordsRow.className = "line-words-row";

      const juncByLeftIdx = new Map(line.junctions.map((j) => [j.leftWordIdx, j]));

      line.words.forEach((w, wIdx) => {
        const wordWrap = document.createElement(w.isAmbiguous ? "button" : "div");
        if (w.isAmbiguous) {
          wordWrap.type = "button";
          wordWrap.title = "आघात पर्याय बदलण्यासाठी क्लिक करा";
        }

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

        const wordText = document.createElement("span");
        wordText.className = "kavya-word-text";
        wordText.textContent = w.word;
        wordTop.appendChild(wordText);

        if (w.isAmbiguous) {
          const toggleIcon = document.createElement("span");
          toggleIcon.className = "ambiguity-icon";
          toggleIcon.textContent = "⇄";
          wordTop.appendChild(toggleIcon);
        }

        const akRow = document.createElement("div");
        akRow.className = "kavya-ak-row";

        w.aksharas.forEach((ak, aIdx) => {
          const isGuru = w.weights[aIdx] === 2;
          const chip = document.createElement("span");
          chip.className = isGuru ? "mini-ak is-guru" : "mini-ak is-laghu";
          chip.textContent = `${ak} (${isGuru ? "गा" : "ल"})`;
          akRow.appendChild(chip);
        });

        wordWrap.appendChild(wordTop);
        wordWrap.appendChild(akRow);

        if (w.isAmbiguous) {
          wordWrap.addEventListener("click", () => {
            const current =
              overrides[w.siteId] !== undefined ? overrides[w.siteId] : w.chosenCandIdx;
            overrides[w.siteId] = (current + 1) % w.candidateCount;
            analyzeCurrent();
          });
        }

        wordsRow.appendChild(wordWrap);

        // Render cross-word āghāta junction toggle if applicable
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
          jBtn.title = "पदान्त आघात (दोन शब्दांमधील आघात) बदलण्यासाठी क्लिक करा";
          jBtn.textContent = junc.applied ? "आघात ✓" : "आघात ?";
          jBtn.addEventListener("click", () => {
            overrides[junc.siteId] = !junc.applied;
            analyzeCurrent();
          });
          wordsRow.appendChild(jBtn);
        }
      });

      card.appendChild(head);
      card.appendChild(wordsRow);

      if (line.aghataNotes.length > 0) {
        const noteEl = document.createElement("p");
        noteEl.className = "line-note";
        noteEl.textContent = line.aghataNotes.join(" · ");
        card.appendChild(noteEl);
      }

      lineList.appendChild(card);
    }
  }

  function analyzeCurrent() {
    const res = window.VruttaKavya.analyzeKavya(input.value, overrides);
    outputSection.hidden = false;

    if (!res.valid) {
      summaryBadge.textContent = "अपूर्ण";
      outputMessage.textContent = res.error;
      errorBox.hidden = false;
      resultBox.hidden = true;
      return;
    }

    errorBox.hidden = true;
    resultBox.hidden = false;

    const primary = res.topMeters[0];
    summaryBadge.textContent = `${primary.name} (${toMarathiDigits(primary.probability)}%)`;
    kavyaMetaPill.textContent = `${toMarathiDigits(res.lineCount)} ओळी · ${toMarathiDigits(
      res.wordCount
    )} शब्द`;

    resetOverridesBtn.hidden = res.overrideCount === 0;

    renderMeters(res.topMeters);
    renderExplanation(primary);
    renderLines(res.lines);
  }

  input.addEventListener("input", () => {
    overrides = {};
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
        updateCounts();
        analyzeCurrent();
      }
    });
  }
})();
