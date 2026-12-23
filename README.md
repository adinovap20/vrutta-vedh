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
- **Marathi Ghazal MCP Server (`mcp/server.js`):** Zero-dependency Model Context Protocol (MCP) server over `stdio` that guides AI assistants to write metrically accurate Marathi ghazals—preventing hallucinations in *laghu–guru* weights, *āghāta*, *yati*, *matla*, *qafiya*, and *radif*.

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
├── mcp/
│   ├── ghazal-engine.js      # Ghazal bahar, qafiya-radif & misra validation engine
│   ├── ghazal-guide.js       # Rules resource & guided composition prompts
│   └── server.js             # Zero-dependency Node.js MCP stdio server
├── tests/
│   ├── kavya.test.js         # Meter identification tests
│   ├── mcp.test.js           # Ghazal validator & MCP stdio protocol tests
│   └── prosody.test.js       # Akshara & laghu–guru tests
├── .editorconfig
├── .gitignore
├── favicon.svg
├── index.html                # Kavya analyzer page
├── word.html                 # Word checker page
├── learn.html                # Learning guide & meter dictionary
├── LICENSE
├── Makefile                  # Local server, MCP & check/test targets
├── package.json              # Node.js metadata, scripts & MCP bin entry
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

To verify required files, check JavaScript syntax, and run the test suite (requires Node.js 18+):

```bash
make check
```

Or run the test suite via npm:

```bash
npm test
```

---

## MCP Server Setup (AI Marathi Ghazal Guide)

LLMs frequently hallucinate Marathi prosody (*laghu–guru* weights, *jodakshara āghāta*, *anusvara*, *yati*, and *qafiya–radif* structure) when generating ghazals from memory. The included MCP server exposes `vrutta-vedh`'s deterministic prosody engine so any MCP-compatible AI assistant can verify every word, *qafiya*, *radif*, and *misra* as it writes.

### Prerequisites

- **Node.js 18+** (no `npm install` or external packages required — uses only built-in Node.js modules).
- Clone this repository locally and note its absolute path (replace `/ABSOLUTE/PATH/TO/vrutta-vedh` in the configs below).

You can verify the server starts cleanly with:

```bash
node /ABSOLUTE/PATH/TO/vrutta-vedh/mcp/server.js --help
```

### Client Configuration

#### Claude Desktop

Add to `claude_desktop_config.json` (macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`, Windows: `%APPDATA%\Claude\claude_desktop_config.json`, Linux: `~/.config/Claude/claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "vrutta-vedh": {
      "command": "node",
      "args": ["/ABSOLUTE/PATH/TO/vrutta-vedh/mcp/server.js"]
    }
  }
}
```

#### Cursor / Antigravity / Gemini CLI

Add the same `mcpServers` entry to `.cursor/mcp.json` (Cursor), `~/.gemini/settings.json` (Gemini CLI), or your Antigravity `mcp_config.json`:

```json
{
  "mcpServers": {
    "vrutta-vedh": {
      "command": "node",
      "args": ["/ABSOLUTE/PATH/TO/vrutta-vedh/mcp/server.js"]
    }
  }
}
```

#### VS Code (GitHub Copilot MCP)

Add to `.vscode/mcp.json` in your workspace:

```json
{
  "servers": {
    "vrutta-vedh": {
      "type": "stdio",
      "command": "node",
      "args": ["/ABSOLUTE/PATH/TO/vrutta-vedh/mcp/server.js"]
    }
  }
}
```

#### Claude Code

```bash
claude mcp add vrutta-vedh -- node /ABSOLUTE/PATH/TO/vrutta-vedh/mcp/server.js
```

### Available MCP Tools, Resources & Prompts

| Type | Name / URI | Purpose |
| :--- | :--- | :--- |
| Tool | `list_ghazal_bahars` | Browse/search the 38 built-in ghazal bahars (or all 161 meters) by name, arakan, or akshara count. |
| Tool | `get_bahar_guide` | Get the slot-by-slot `ल`/`गा` blueprint, yati positions, and composition tips for a bahar or custom pattern. |
| Tool | `analyze_word_prosody` | Inspect Marathi words for exact aksharas, `ल`/`गा` weights, matras, and *jodakshara āghāta* candidates. |
| Tool | `check_qafiya_radif` | Verify phonetic *qafiya* rhymes, detect duplicates, check `(qafiya + radif)` weight uniformity, and compute the remaining prefix pattern for a bahar. |
| Tool | `check_misra` | Verify a single line (*misra*) against a bahar, pinpointing exact mismatched akshara slots, *yati* breaks, and *radif*/*qafiya* role rules. |
| Tool | `validate_ghazal` | Run a full end-to-end audit of a complete ghazal (meter, *yati*, *matla*, *sher* couplets, *qafiya*, *radif*, odd-line checks, and *maqta* *takhallus*). |
| Resource | `ghazal://guide/rules` | Marathi prosody & ghazal composition rulebook (anti-hallucination checklist). |
| Resource | `ghazal://bahars/catalog` | Full JSON catalog of all 38 built-in ghazal bahars. |
| Prompt | `write-marathi-ghazal` | Guided workflow prompt for writing a verified Marathi ghazal from a topic. |
| Prompt | `fix-marathi-ghazal` | Guided workflow prompt for auditing and repairing an existing ghazal draft. |

### Recommended AI Workflow

1. **Pick a Bahar:** Call `list_ghazal_bahars` and `get_bahar_guide` to lock onto an exact `ल–गा` pattern and *yati*.
2. **Verify Qafiya & Radif First:** Call `check_qafiya_radif` with your proposed *radif* and *qafiya* list + `bahar` to ensure strong rhymes and tail compatibility before drafting lines.
3. **Draft & Verify Line-by-Line:** Check uncertain words with `analyze_word_prosody` and verify every *misra* with `check_misra` (`matla_1`, `matla_2`, `ula`, `sani`).
4. **Full Audit:** Run `validate_ghazal` on the complete ghazal and resolve any reported errors or warnings before presenting the final poem.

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
