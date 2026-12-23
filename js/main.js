(() => {
  "use strict";

  const root = document.documentElement;
  const form = document.getElementById("ghazal-form");
  const input = document.getElementById("ghazal-input");
  const clearBtn = document.getElementById("clear-btn");
  const liveCounts = document.getElementById("live-counts");
  const outputSection = document.getElementById("output-section");
  const outputMessage = document.getElementById("output-message");
  const themeToggle = document.getElementById("theme-toggle");

  // Restore saved theme preference if present
  try {
    const savedTheme = localStorage.getItem("vrutta-vedh-theme");
    if (savedTheme === "light" || savedTheme === "dark") {
      root.dataset.theme = savedTheme;
    }
  } catch {
    // Ignore storage errors (e.g., private browsing restrictions)
  }

  function currentTheme() {
    if (root.dataset.theme === "light" || root.dataset.theme === "dark") {
      return root.dataset.theme;
    }
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }

  themeToggle.addEventListener("click", () => {
    const next = currentTheme() === "dark" ? "light" : "dark";
    root.dataset.theme = next;
    try {
      localStorage.setItem("vrutta-vedh-theme", next);
    } catch {
      // Ignore storage errors
    }
  });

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
