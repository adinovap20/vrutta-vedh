# वृत्तवेध (vrutta-vedh)

A pure **HTML, CSS, and JavaScript** web tool (planned for GitHub Pages) for Marathi Ghazal writers and students. It will parse any Marathi ghazal and analyze it to identify probable *vruttas* (meters) along with details such as *matras*, *aksharas*, and *laghu–guru* patterns.

> **Status:** Initial UI shell and repository setup. Analysis engine code will be added in upcoming sessions.

---

## Goals

- Pure HTML, CSS, and JavaScript with no build step and good runtime performance.
- Hosted directly on GitHub Pages.
- Account for Marathi prosodic ambiguity—especially around *jodaksharas* (conjuncts) and whether spoken pressure (*āghāta*) lengthens the preceding syllable—using probable/weighted matching rather than a single rigid Sanskrit-style scan.

---

## Repository Contents

```text
vrutta-vedh/
├── .github/
│   └── workflows/
│       └── deploy.yml      # GitHub Pages deployment
├── css/
│   └── styles.css          # Lightweight responsive styles (light/dark)
├── js/
│   └── main.js             # Basic UI wiring (no engine code yet)
├── .editorconfig
├── .gitignore
├── index.html              # Basic semantic HTML5 page shell
├── LICENSE
├── Makefile                # Local dev server & basic check targets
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

To run the basic file and syntax check:

```bash
make check
```

---

## GitHub Pages

[.github/workflows/deploy.yml](.github/workflows/deploy.yml) deploys the site to GitHub Pages on pushes to `main`.

To enable it in GitHub:
1. Go to **Settings → Pages**.
2. Under **Build and deployment → Source**, select **GitHub Actions**.

---

## License

MIT — see [LICENSE](LICENSE).
