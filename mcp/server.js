#!/usr/bin/env node
"use strict";

const {
  listBahars,
  getBaharGuide,
  analyzeWords,
  checkQafiyaRadif,
  checkMisra,
  validateGhazal,
} = require("./ghazal-engine.js");
const {
  SERVER_INSTRUCTIONS,
  RULES_MARKDOWN,
  buildWriteGhazalPrompt,
  buildFixGhazalPrompt,
} = require("./ghazal-guide.js");

const SERVER_NAME = "vrutta-vedh-ghazal-mcp";
const SERVER_VERSION = "1.0.0";
const SUPPORTED_PROTOCOL_VERSIONS = [
  "2025-11-25",
  "2025-06-18",
  "2025-03-26",
  "2024-11-05",
];

const TOOLS = [
  {
    name: "list_ghazal_bahars",
    description:
      "List or search Marathi Ghazal Bahars (38 built-in meters, or all 161 meters if include_all_meters=true) with exact Laghu-Guru patterns, akshara counts, matra counts, yati positions, and arakan info.",
    inputSchema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description:
            "Optional search keyword in Marathi or transliterated ID (e.g. 'रमल', 'हजज', 'अखरब', 'मुजारे', 'लगागागा').",
        },
        akshara_count: {
          type: "integer",
          description: "Optional filter by exact akshara count per misra (e.g. 12, 14, 15, 16).",
        },
        popular_only: {
          type: "boolean",
          description: "If true, return only curated popular Marathi ghazal bahars.",
        },
        include_all_meters: {
          type: "boolean",
          description: "If true, include non-ghazal Marathi vruttas/chhands as well.",
        },
      },
    },
  },
  {
    name: "get_bahar_guide",
    description:
      "Get the complete slot-by-slot composition blueprint for a specific Marathi Ghazal Bahar (by ID, Marathi name, or custom pattern like '2122 2122 2122 212'). Call this BEFORE drafting lines.",
    inputSchema: {
      type: "object",
      properties: {
        bahar: {
          type: "string",
          description:
            "Bahar ID (e.g. 'ramal_musamman_mahzuf'), Marathi name (e.g. 'रमल मुसम्मन महजूफ'), or custom pattern ('2122 2122 2122 212' or 'गालगागा गालगागा गालगागा गालगा').",
        },
      },
      required: ["bahar"],
    },
  },
  {
    name: "analyze_word_prosody",
    description:
      "Analyze one or more Marathi words into aksharas, Laghu-Guru (ल/गा) weights, matra counts, and jodakshara āghāta ambiguity candidates. Use this instead of guessing syllable weights.",
    inputSchema: {
      type: "object",
      properties: {
        words: {
          oneOf: [
            { type: "string" },
            { type: "array", items: { type: "string" } },
          ],
          description:
            "Space-separated Marathi words or an array of Marathi words (e.g. 'सावली अंधार सत्य तुम्ही' or ['रात', 'बात']).",
        },
      },
      required: ["words"],
    },
  },
  {
    name: "check_qafiya_radif",
    description:
      "Verify a proposed Radif and list of Qafiya words BEFORE writing shers. Checks phonetic rhyme quality, duplicate qafiyas, uniform (qafiya + radif) Laghu-Guru weights, and tail compatibility with the chosen Bahar (returning the exact remaining prefix pattern to fill).",
    inputSchema: {
      type: "object",
      properties: {
        qafiyas: {
          type: "array",
          items: { type: "string" },
          description:
            "Array of at least 2 distinct candidate qafiya words (e.g. ['रात', 'बात', 'वात', 'हात']).",
        },
        radif: {
          type: "string",
          description:
            "Optional fixed refrain phrase appearing at the end of every rhyming line (omit or pass '' for a ghair-muraddaf ghazal).",
        },
        bahar: {
          type: "string",
          description:
            "Optional target bahar ID, Marathi name, or custom pattern to check tail compatibility.",
        },
      },
      required: ["qafiyas"],
    },
  },
  {
    name: "check_misra",
    description:
      "Verify a single Marathi ghazal line (misra) against a target Bahar and optional role/radif/qafiya constraints. Returns exact mismatched akshara positions, yati breaks, and rhyme check.",
    inputSchema: {
      type: "object",
      properties: {
        line: {
          type: "string",
          description: "A single Marathi Devanagari line (misra).",
        },
        bahar: {
          type: "string",
          description: "Target bahar ID, Marathi name, or custom pattern.",
        },
        line_role: {
          type: "string",
          enum: ["matla_1", "matla_2", "ula", "sani", "any"],
          description:
            "Role of the line: 'matla_1'/'matla_2' (rhyming), 'sani' (even line, rhyming), 'ula' (odd line of sher 2+, should NOT end with radif), or 'any'.",
        },
        radif: {
          type: "string",
          description: "Expected radif phrase (pass '' for ghair-muraddaf).",
        },
        expected_qafiya: {
          type: "string",
          description: "Optional anchor/expected qafiya word to verify rhyme against.",
        },
        strict_antya: {
          type: "boolean",
          description:
            "If true, disallow last-akshara paadanta Laghu/Guru relaxation.",
        },
      },
      required: ["line", "bahar"],
    },
  },
  {
    name: "validate_ghazal",
    description:
      "Run a complete audit on a full Marathi ghazal (Bahar/vazan, Yati, couplet count, Matla, Radif, Qafiya rhyme & uniqueness, odd-line non-rhyming check, and optional Maqta takhallus). Always call this before finalizing a ghazal.",
    inputSchema: {
      type: "object",
      properties: {
        ghazal: {
          type: "string",
          description: "Full Marathi ghazal text (one misra per line; blank lines between shers allowed).",
        },
        bahar: {
          type: "string",
          description:
            "Optional target bahar ID, Marathi name, or custom pattern. If omitted, auto-detects the top matching bahar.",
        },
        radif: {
          type: "string",
          description:
            "Optional expected radif. If omitted, inferred from Matla lines 1 and 2. Pass '' to assert ghair-muraddaf (no radif).",
        },
        takhallus: {
          type: "string",
          description:
            "Optional poet pen name expected to appear in the final sher (Maqta).",
        },
        strict_antya: {
          type: "boolean",
          description:
            "If true, disallow last-akshara paadanta Laghu/Guru relaxation.",
        },
      },
      required: ["ghazal"],
    },
  },
];

const RESOURCES = [
  {
    uri: "ghazal://guide/rules",
    name: "marathi-ghazal-rules",
    title: "Marathi Ghazal Prosody & Writing Rules",
    description:
      "Comprehensive guide to Marathi Laghu-Guru, Jodakshara āghāta, Yati, Matla, Sher, Qafiya, Radif, Maqta, and common AI mistakes.",
    mimeType: "text/markdown",
  },
  {
    uri: "ghazal://bahars/catalog",
    name: "marathi-ghazal-bahars-catalog",
    title: "Built-in Marathi Ghazal Bahars Catalog",
    description:
      "Complete JSON catalog of all 38 Marathi ghazal bahars from vrutta-db.js with patterns, matras, and yati.",
    mimeType: "application/json",
  },
];

const PROMPTS = [
  {
    name: "write-marathi-ghazal",
    description:
      "Step-by-step tool-verified workflow to compose a metrically accurate Marathi ghazal without hallucinating vazan, qafiya, or radif.",
    arguments: [
      {
        name: "topic",
        description: "Theme or mood of the ghazal (e.g. 'पाऊस आणि आठवणी', 'संघर्ष').",
        required: true,
      },
      {
        name: "bahar",
        description: "Optional preferred bahar ID or Marathi name.",
        required: false,
      },
      {
        name: "radif",
        description: "Optional preferred radif phrase (or empty string for ghair-muraddaf).",
        required: false,
      },
      {
        name: "shers",
        description: "Number of shers (default: 5).",
        required: false,
      },
      {
        name: "takhallus",
        description: "Optional poet pen name (takhallus) for the final Maqta sher.",
        required: false,
      },
    ],
  },
  {
    name: "fix-marathi-ghazal",
    description:
      "Audit an existing Marathi ghazal draft and repair meter (vazan), yati, qafiya, and radif errors using vrutta-vedh tools.",
    arguments: [
      {
        name: "draft",
        description: "The Marathi ghazal draft to audit and fix.",
        required: true,
      },
      {
        name: "bahar",
        description: "Optional target bahar ID or name.",
        required: false,
      },
    ],
  },
];

function executeTool(name, args = {}) {
  switch (name) {
    case "list_ghazal_bahars":
      return listBahars(args);
    case "get_bahar_guide":
      if (!args || typeof args.bahar !== "string" || !args.bahar.trim()) {
        throw new InvalidParamsError("Missing required string parameter: bahar");
      }
      return getBaharGuide(args.bahar);
    case "analyze_word_prosody":
      if (!args || args.words === undefined || args.words === null) {
        throw new InvalidParamsError("Missing required parameter: words");
      }
      return analyzeWords(args.words);
    case "check_qafiya_radif":
      if (!args || !Array.isArray(args.qafiyas)) {
        throw new InvalidParamsError("Missing required array parameter: qafiyas");
      }
      return checkQafiyaRadif(args);
    case "check_misra":
      if (!args || typeof args.line !== "string" || typeof args.bahar !== "string") {
        throw new InvalidParamsError("Missing required string parameters: line and bahar");
      }
      return checkMisra(args);
    case "validate_ghazal":
      if (!args || typeof args.ghazal !== "string") {
        throw new InvalidParamsError("Missing required string parameter: ghazal");
      }
      return validateGhazal(args);
    default:
      throw new InvalidParamsError(`Unknown tool: ${name}`);
  }
}

function readResource(uri) {
  if (uri === "ghazal://guide/rules") {
    return {
      contents: [
        {
          uri,
          mimeType: "text/markdown",
          text: RULES_MARKDOWN,
        },
      ],
    };
  }
  if (uri === "ghazal://bahars/catalog") {
    return {
      contents: [
        {
          uri,
          mimeType: "application/json",
          text: JSON.stringify(listBahars(), null, 2),
        },
      ],
    };
  }
  throw new InvalidParamsError(`Unknown resource URI: ${uri}`, -32002);
}

function getPrompt(name, args = {}) {
  if (name === "write-marathi-ghazal") {
    if (!args || typeof args.topic !== "string" || !args.topic.trim()) {
      throw new InvalidParamsError("Missing required prompt argument: topic");
    }
    return {
      description: "Tool-verified workflow for composing an authentic Marathi ghazal.",
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: buildWriteGhazalPrompt(args),
          },
        },
      ],
    };
  }
  if (name === "fix-marathi-ghazal") {
    if (!args || typeof args.draft !== "string" || !args.draft.trim()) {
      throw new InvalidParamsError("Missing required prompt argument: draft");
    }
    return {
      description: "Audit and repair a Marathi ghazal draft.",
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: buildFixGhazalPrompt(args),
          },
        },
      ],
    };
  }
  throw new InvalidParamsError(`Unknown prompt: ${name}`);
}

class InvalidParamsError extends Error {
  constructor(message, code = -32602) {
    super(message);
    this.code = code;
  }
}

function writeJsonRpc(msg) {
  process.stdout.write(`${JSON.stringify(msg)}\n`);
}

function handleMessage(msg) {
  if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
    if (msg && msg.id !== undefined) {
      writeJsonRpc({
        jsonrpc: "2.0",
        id: msg.id,
        error: { code: -32600, message: "Invalid Request" },
      });
    }
    return;
  }

  const { id, method, params } = msg;

  // Notifications have no id and expect no response
  if (id === undefined || id === null) {
    return;
  }

  try {
    let result;
    switch (method) {
      case "initialize": {
        const requestedVersion = params && params.protocolVersion;
        const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.includes(requestedVersion)
          ? requestedVersion
          : "2025-03-26";
        result = {
          protocolVersion,
          capabilities: {
            tools: { listChanged: false },
            resources: { subscribe: false, listChanged: false },
            prompts: { listChanged: false },
          },
          serverInfo: {
            name: SERVER_NAME,
            version: SERVER_VERSION,
          },
          instructions: SERVER_INSTRUCTIONS,
        };
        break;
      }
      case "ping":
        result = {};
        break;
      case "tools/list":
        result = { tools: TOOLS };
        break;
      case "tools/call": {
        const toolName = params && params.name;
        const toolArgs = (params && params.arguments) || {};
        const output = executeTool(toolName, toolArgs);
        result = {
          content: [
            {
              type: "text",
              text: JSON.stringify(output, null, 2),
            },
          ],
          isError: false,
        };
        break;
      }
      case "resources/list":
        result = { resources: RESOURCES };
        break;
      case "resources/read": {
        const uri = params && params.uri;
        if (typeof uri !== "string" || !uri) {
          throw new InvalidParamsError("Missing required parameter: uri");
        }
        result = readResource(uri);
        break;
      }
      case "prompts/list":
        result = { prompts: PROMPTS };
        break;
      case "prompts/get": {
        const promptName = params && params.name;
        const promptArgs = (params && params.arguments) || {};
        if (typeof promptName !== "string" || !promptName) {
          throw new InvalidParamsError("Missing required parameter: name");
        }
        result = getPrompt(promptName, promptArgs);
        break;
      }
      default:
        writeJsonRpc({
          jsonrpc: "2.0",
          id,
          error: { code: -32601, message: `Method not found: ${method}` },
        });
        return;
    }

    writeJsonRpc({ jsonrpc: "2.0", id, result });
  } catch (err) {
    if (err instanceof InvalidParamsError) {
      writeJsonRpc({
        jsonrpc: "2.0",
        id,
        error: { code: err.code, message: err.message },
      });
      return;
    }
    writeJsonRpc({
      jsonrpc: "2.0",
      id,
      error: {
        code: -32603,
        message: err && err.message ? err.message : "Internal server error",
      },
    });
  }
}

function startStdioServer() {
  let buffer = "";
  process.stdin.setEncoding("utf8");

  process.stdin.on("data", (chunk) => {
    buffer += chunk;
    let newlineIdx = buffer.indexOf("\n");
    while (newlineIdx !== -1) {
      const line = buffer.slice(0, newlineIdx).replace(/\r$/, "").trim();
      buffer = buffer.slice(newlineIdx + 1);
      if (line.length > 0) {
        try {
          const parsed = JSON.parse(line);
          handleMessage(parsed);
        } catch (err) {
          writeJsonRpc({
            jsonrpc: "2.0",
            id: null,
            error: { code: -32700, message: `Parse error: ${err.message}` },
          });
        }
      }
      newlineIdx = buffer.indexOf("\n");
    }
  });

  process.stdin.on("end", () => {
    const trailing = buffer.trim();
    if (trailing.length > 0) {
      try {
        handleMessage(JSON.parse(trailing));
      } catch (err) {
        writeJsonRpc({
          jsonrpc: "2.0",
          id: null,
          error: { code: -32700, message: `Parse error: ${err.message}` },
        });
      }
    }
  });
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.includes("--help") || args.includes("-h")) {
    process.stderr.write(
      `${SERVER_NAME} v${SERVER_VERSION} — MCP stdio server for Marathi Ghazal composition & verification.\n` +
        "Usage: node mcp/server.js\n" +
        "Runs over stdio using JSON-RPC 2.0 (Model Context Protocol).\n"
    );
    process.exit(0);
  }
  if (args.includes("--version") || args.includes("-v")) {
    process.stderr.write(`${SERVER_VERSION}\n`);
    process.exit(0);
  }
  startStdioServer();
}

module.exports = {
  TOOLS,
  RESOURCES,
  PROMPTS,
  executeTool,
  readResource,
  getPrompt,
  handleMessage,
};
