(() => {
  "use strict";

  const form = document.getElementById("word-form");
  const input = document.getElementById("word-input");
  const clearBtn = document.getElementById("clear-word-btn");
  const exampleChips = document.querySelectorAll(".example-chip");

  const outputSection = document.getElementById("word-output-section");
  const summaryBadge = document.getElementById("word-summary-badge");
  const errorBox = document.getElementById("word-error-box");
  const errorMsg = document.getElementById("word-error-msg");
  const resultBox = document.getElementById("word-result-box");

  const candidateCount = document.getElementById("candidate-count");
  const candidateList = document.getElementById("candidate-list");

  const DEVANAGARI_DIGITS = ["०", "१", "२", "३", "४", "५", "६", "७", "८", "९"];

  function toMarathiDigits(num) {
    return String(num)
      .split("")
      .map((ch) => (ch >= "0" && ch <= "9" ? DEVANAGARI_DIGITS[Number(ch)] : ch))
      .join("");
  }

  function renderResult(res) {
    outputSection.hidden = false;

    if (!res.valid) {
      summaryBadge.textContent = "अपूर्ण";
      errorMsg.textContent = res.error;
      errorBox.hidden = false;
      resultBox.hidden = true;
      return;
    }

    errorBox.hidden = true;
    resultBox.hidden = false;

    const candCount = res.candidates.length;

    summaryBadge.textContent = res.word;
    candidateCount.textContent =
      candCount === 1
        ? "१ निश्चित क्रम"
        : `${toMarathiDigits(candCount)} संभाव्य क्रम`;

    // Render ranked candidates with their prosodic aksharas
    candidateList.replaceChildren();
    for (const cand of res.candidates) {
      const card = document.createElement("article");
      card.className = cand.rank === 1 ? "candidate-card is-primary" : "candidate-card";

      const top = document.createElement("div");
      top.className = "candidate-top";

      const rankWrap = document.createElement("div");
      rankWrap.className = "candidate-rank-wrap";

      const rankBadge = document.createElement("span");
      rankBadge.className = cand.rank === 1 ? "rank-badge is-primary" : "rank-badge";
      rankBadge.textContent =
        candCount === 1
          ? cand.label
          : `प्राधान्य ${toMarathiDigits(cand.rank)} · ${cand.label}`;

      const patternSummary = document.createElement("span");
      patternSummary.className = "pattern-summary";
      patternSummary.textContent = cand.patternLg;

      rankWrap.appendChild(rankBadge);
      rankWrap.appendChild(patternSummary);

      const aksharaMeta = document.createElement("span");
      aksharaMeta.className = "meta-pill";
      aksharaMeta.textContent = `${toMarathiDigits(cand.aksharas.length)} अक्षरे · ${toMarathiDigits(cand.matraCount)} मात्रा`;

      top.appendChild(rankWrap);
      top.appendChild(aksharaMeta);

      const pairsRow = document.createElement("div");
      pairsRow.className = "lg-pairs";

      const detailBox = document.createElement("div");
      detailBox.className = "inline-detail-box";
      detailBox.hidden = true;

      cand.aksharas.forEach((akTextVal, idx) => {
        const w = cand.weights[idx];
        const isGuru = w === 2;
        const reason =
          (cand.reasons && cand.reasons[idx]) ||
          (isGuru ? "दीर्घ उच्चार असल्याने गुरू (गा = २ मात्रा)." : "ह्रस्व उच्चार असल्याने लघू (ल = १ मात्रा).");

        const pair = document.createElement("button");
        pair.type = "button";
        pair.className = "lg-pair is-clickable";
        pair.setAttribute("aria-expanded", "false");
        pair.title = "स्पष्टीकरण पाहण्यासाठी क्लिक करा";

        const akText = document.createElement("span");
        akText.className = "lg-akshara";
        akText.textContent = akTextVal;

        const weightBadge = document.createElement("span");
        weightBadge.className = isGuru ? "lg-badge is-guru" : "lg-badge is-laghu";
        weightBadge.textContent = isGuru ? "गा (२)" : "ल (१)";

        pair.appendChild(akText);
        pair.appendChild(weightBadge);

        pair.addEventListener("click", () => {
          const wasActive = pair.classList.contains("is-selected");
          for (const sib of pairsRow.querySelectorAll(".lg-pair")) {
            sib.classList.remove("is-selected");
            sib.setAttribute("aria-expanded", "false");
          }
          if (wasActive) {
            detailBox.hidden = true;
            return;
          }
          pair.classList.add("is-selected");
          pair.setAttribute("aria-expanded", "true");
          detailBox.hidden = false;
          detailBox.textContent = `‘${akTextVal}’ (${toMarathiDigits(idx + 1)}वे अक्षर): ${reason}`;
        });

        pairsRow.appendChild(pair);
      });

      const noteEl = document.createElement("p");
      noteEl.className = "candidate-note";
      noteEl.textContent = cand.note;

      card.appendChild(top);
      card.appendChild(pairsRow);
      card.appendChild(detailBox);
      card.appendChild(noteEl);
      candidateList.appendChild(card);
    }
  }

  function analyzeCurrent() {
    const res = window.VruttaProsody.analyzeWord(input.value);
    renderResult(res);
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    analyzeCurrent();
  });

  clearBtn.addEventListener("click", () => {
    input.value = "";
    outputSection.hidden = true;
    candidateList.replaceChildren();
    input.focus();
  });

  for (const chip of exampleChips) {
    chip.addEventListener("click", () => {
      input.value = chip.dataset.word || "";
      analyzeCurrent();
    });
  }
})();
