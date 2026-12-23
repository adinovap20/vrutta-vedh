# वृत्तवेध (vrutta-vedh)

A pure **HTML, CSS, and JavaScript** web tool (planned for GitHub Pages) for Marathi Ghazal writers and students. It will parse any Marathi ghazal and analyze it to identify probable *vruttas* (meters) along with details such as *matras*, *aksharas*, and *laghu–guru* patterns.

> **Status:** Initial repository setup. Application layout and implementation will be added in upcoming sessions.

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
├── .editorconfig
├── .gitignore
├── LICENSE
└── README.md
```

---

## GitHub Pages

[.github/workflows/deploy.yml](.github/workflows/deploy.yml) is set up to deploy the site to GitHub Pages on pushes to `main`.

To enable it in GitHub:
1. Go to **Settings → Pages**.
2. Under **Build and deployment → Source**, select **GitHub Actions**.

---

## License

MIT — see [LICENSE](LICENSE).
