# वृत्तवेध (vrutta-vedh)

A pure **HTML, CSS, and JavaScript** web tool for Marathi poets, ghazal writers, and students. It analyzes Marathi poetry (*kavya*, *ghazal*, *matravrutta*, *abhang*, *ovi*, and *shloka*) to identify probable *vruttas* and *bahars* along with *matras*, *aksharas*, *yati*, and *laghu–guru* patterns.

**Live Site:** [adinovap20.github.io/vrutta-vedh](https://adinovap20.github.io/vrutta-vedh/) · **Repository:** [github.com/adinovap20/vrutta-vedh](https://github.com/adinovap20/vrutta-vedh)

---

## Features

- **Kavya Analyzer (`index.html`):** Paste any ghazal, poem, or stanza to get probable meter/bahar rankings with confidence scores, explanations of why each meter matched, and line-by-line *laghu–guru* scans.
- **Ambiguity & Āghāta Handling:** Accounts for Marathi prosodic ambiguity around *jodaksharas* (conjuncts), soft conjuncts (*म्ह, न्ह, ल्ह, व्ह*), and rare cross-word *padānta āghāta*. Click any ambiguous word or junction pill to override its reading and re-score instantly.
- **Word Checker (`word.html`):** Inspect any single Marathi word's *akshara* breakdown and ranked *laghu–guru* candidates.
- **Learning Guide (`learn.html`):** Concise Marathi guide covering *laghu–guru*, *āghāta*, *yati*, *āvartan*, *aṣṭagaṇa* (*यमाताराजभानसलगा*), and a searchable/filterable dictionary of meters and bahars.
- **Built-in Meter Database (161 entries):**
  - 83 *Aksharaganavrutta* (अक्षरगणवृत्ते)
  - 38 *Ghazal Bahar* (गझल बहर)
  - 34 *Matravrutta* (मात्रावृत्ते)
  - 6 *Chhand / Abhang–Ovi–Ghanakshari* (छंद / अभंग–ओवी)
  - Plus *Muktachhand* fallback detection
- **Zero Build Step:** Static HTML/CSS/JS with light/dark theme support and responsive layout, deployed directly on GitHub Pages.

---

## Repository Structure

```text
vrutta-vedh/
├── .github/
│   └── workflows/
│       └── deploy.yml        # GitHub Pages deployment
├── css/
│   └── styles.css            # Responsive styles (light/dark)
├── js/
│   ├── kavya.js              # Full-poem meter matching & scoring engine
│   ├── learn.js              # Learning guide filter & search UI
│   ├── main.js               # Kavya analyzer UI & override handling
│   ├── prosody.js            # Akshara splitting & laghu–guru candidate engine
│   ├── theme.js              # Light/dark theme toggle
│   ├── vrutta-db.js          # Meter, bahar, and chhand database (161 entries)
│   └── word.js               # Word checker UI
├── tests/
│   ├── kavya.test.js         # Meter identification tests
│   └── prosody.test.js       # Akshara & laghu–guru tests
├── .editorconfig
├── .gitignore
├── favicon.svg
├── index.html                # Kavya analyzer page
├── word.html                 # Word checker page
├── learn.html                # Learning guide & meter dictionary
├── LICENSE
├── Makefile                  # Local server & check/test targets
└── README.md
```

---

## Local Development

```bash
make serve
```

Then open `http://127.0.0.1:8000` in your browser. You can override the host or port:

```bash
make serve PORT=3000
```

To verify required files, check JavaScript syntax, and run the test suite (requires Node.js):

```bash
make check
```

---

## GitHub Pages

[.github/workflows/deploy.yml](.github/workflows/deploy.yml) deploys the static site to GitHub Pages on pushes to `main`.

To enable it in GitHub:
1. Go to **Settings → Pages**.
2. Under **Build and deployment → Source**, select **GitHub Actions**.

---

## Acknowledgements

- **Google Antigravity** was used to help with writing the code for this project.

---

## License

MIT — see [LICENSE](LICENSE).
