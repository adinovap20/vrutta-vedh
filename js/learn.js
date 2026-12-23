(() => {
  "use strict";

  const meterGrid = document.getElementById("db-meter-grid");
  const countPill = document.getElementById("db-count-pill");
  const searchInput = document.getElementById("learn-search");
  const filterTabs = document.querySelectorAll(".filter-tab[data-category]");

  const DEVANAGARI_DIGITS = ["०", "१", "२", "३", "४", "५", "६", "७", "८", "९"];
  let activeCategory = "all";

  function toMarathiDigits(num) {
    return String(num)
      .split("")
      .map((ch) => (ch >= "0" && ch <= "9" ? DEVANAGARI_DIGITS[Number(ch)] : ch))
      .join("");
  }

  function formatPatternGrouped(weights, category) {
    const tokens = weights.map((w) => (w === 2 ? "गा" : "ल"));
    if (category === "aksharaganavrutta" && tokens.length >= 6) {
      const groups = [];
      for (let i = 0; i < tokens.length; i += 3) {
        groups.push(tokens.slice(i, i + 3).join(" "));
      }
      return groups.join("  ·  ");
    }
    return tokens.join(" ");
  }

  function renderMeters() {
    const allMeters = window.VruttaDB.getMeters();
    const q = (searchInput.value || "").trim().toLowerCase();

    const filtered = allMeters.filter((m) => {
      if (activeCategory !== "all" && m.category !== activeCategory) {
        return false;
      }
      if (!q) return true;
      const haystack = [m.name, m.categoryLabel, m.ganaInfo || "", m.description || ""]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });

    countPill.textContent = `${toMarathiDigits(filtered.length)} नोंदी`;
    meterGrid.replaceChildren();

    if (filtered.length === 0) {
      const empty = document.createElement("p");
      empty.className = "output-message";
      empty.textContent = "या शोधाशी जुळणारे वृत्त किंवा बहर आढळले नाही.";
      meterGrid.appendChild(empty);
      return;
    }

    for (const m of filtered) {
      const card = document.createElement("article");
      card.className = "db-meter-card";

      const head = document.createElement("div");
      head.className = "db-meter-head";

      const nameEl = document.createElement("h3");
      nameEl.className = "db-meter-name";
      nameEl.textContent = m.name;

      const catBadge = document.createElement("span");
      catBadge.className = "category-badge";
      catBadge.textContent = m.categoryLabel;

      head.appendChild(nameEl);
      head.appendChild(catBadge);

      const descEl = document.createElement("p");
      descEl.className = "db-meter-desc";
      descEl.textContent = m.description || "";

      card.appendChild(head);
      card.appendChild(descEl);

      const metaRows = document.createElement("div");
      metaRows.className = "db-meter-meta";

      if (m.ganaInfo) {
        const ganaPill = document.createElement("span");
        ganaPill.className = "meta-pill";
        ganaPill.textContent = m.ganaInfo;
        metaRows.appendChild(ganaPill);
      }

      if (m.lineMatras && m.lineMatras.length > 0) {
        const matraPill = document.createElement("span");
        matraPill.className = "meta-pill";
        matraPill.textContent = `मात्रा: ${m.lineMatras.map(toMarathiDigits).join(" / ")}`;
        metaRows.appendChild(matraPill);
      } else if (m.charanaMatras && m.charanaMatras.length > 0) {
        const matraPill = document.createElement("span");
        matraPill.className = "meta-pill";
        matraPill.textContent = `मात्रा (चरण): ${m.charanaMatras.map(toMarathiDigits).join("–")}`;
        metaRows.appendChild(matraPill);
      } else if (m.pairedLineMatras && m.pairedLineMatras.length > 0) {
        const matraPill = document.createElement("span");
        matraPill.className = "meta-pill";
        matraPill.textContent = `मात्रा (ओळी): ${m.pairedLineMatras.map(toMarathiDigits).join("–")}`;
        metaRows.appendChild(matraPill);
      } else if (m.matchType === "chhand" && m.aksharaCount) {
        const akPill = document.createElement("span");
        akPill.className = "meta-pill";
        akPill.textContent = `अक्षरे: ${toMarathiDigits(m.aksharaCount)}`;
        metaRows.appendChild(akPill);
      }

      if (m.yati && m.yati.length > 0) {
        const yatiPill = document.createElement("span");
        yatiPill.className = "meta-pill";
        const unit = m.matchType === "matra" ? "मात्रेवर" : "अक्षरावर";
        yatiPill.textContent = `यति: ${m.yati.map(toMarathiDigits).join(", ")} ${unit}`;
        metaRows.appendChild(yatiPill);
      } else if (m.optionalYati && m.optionalYati.length > 0 && m.category === "aksharaganavrutta") {
        const yatiPill = document.createElement("span");
        yatiPill.className = "meta-pill";
        yatiPill.textContent = `यति: पादान्ते (ऐच्छिक ${m.optionalYati.map(toMarathiDigits).join(", ")})`;
        metaRows.appendChild(yatiPill);
      }

      if (metaRows.childElementCount > 0) {
        card.appendChild(metaRows);
      }

      if (m.compiledPatterns && m.compiledPatterns.length > 0) {
        const patEl = document.createElement("div");
        patEl.className = "db-pattern-box";
        if (m.isArdhasama && m.compiledPatterns.length >= 2) {
          patEl.textContent = `विषम: ${formatPatternGrouped(
            m.compiledPatterns[0],
            m.category
          )}  |  सम: ${formatPatternGrouped(m.compiledPatterns[1], m.category)}`;
        } else {
          patEl.textContent = formatPatternGrouped(m.compiledPatterns[0], m.category);
        }
        card.appendChild(patEl);
      }

      meterGrid.appendChild(card);
    }
  }

  for (const tab of filterTabs) {
    tab.addEventListener("click", () => {
      activeCategory = tab.dataset.category || "all";
      for (const t of filterTabs) {
        const isCurrent = t === tab;
        t.classList.toggle("is-active", isCurrent);
        t.setAttribute("aria-selected", isCurrent ? "true" : "false");
      }
      renderMeters();
    });
  }

  searchInput.addEventListener("input", renderMeters);
  renderMeters();
})();
