(() => {
  "use strict";

  const form = document.getElementById("ghazal-form");
  const input = document.getElementById("ghazal-input");
  const clearBtn = document.getElementById("clear-btn");
  const liveCounts = document.getElementById("live-counts");
  const outputSection = document.getElementById("output-section");
  const outputMessage = document.getElementById("output-message");

  function updateCounts() {
    const text = input.value;
    const trimmed = text.trim();
    if (!trimmed) {
      liveCounts.textContent = "0 ओळी · 0 शब्द";
      return;
    }

    const lines = trimmed.split(/\r?\n/).filter((line) => line.trim().length > 0).length;
    const words = trimmed.split(/\s+/).length;
    liveCounts.textContent = `${lines} ओळी · ${words} शब्द`;
  }

  function submitForm() {
    const text = input.value.trim();
    if (!text) {
      outputSection.hidden = true;
      outputMessage.textContent = "";
      input.focus();
      return;
    }

    outputMessage.textContent = "विश्लेषण इंजिन अजून जोडलेले नाही (analysis engine not implemented yet).";
    outputSection.hidden = false;
  }

  input.addEventListener("input", updateCounts);

  input.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      submitForm();
    }
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    submitForm();
  });

  clearBtn.addEventListener("click", () => {
    input.value = "";
    outputMessage.textContent = "";
    outputSection.hidden = true;
    updateCounts();
    input.focus();
  });
})();
