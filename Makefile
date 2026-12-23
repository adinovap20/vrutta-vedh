HOST ?= 127.0.0.1
PORT ?= 8000

.PHONY: help serve check mcp

help:
	@echo "Available targets:"
	@echo "  make serve  - Serve site locally at http://$(HOST):$(PORT)"
	@echo "  make check  - Verify required files, JS syntax, and tests"
	@echo "  make mcp    - Start the Marathi Ghazal MCP stdio server"

serve:
	python3 -m http.server $(PORT) --bind $(HOST)

mcp:
	node mcp/server.js

check:
	test -f index.html
	test -f word.html
	test -f learn.html
	test -f css/styles.css
	test -f js/theme.js
	test -f js/prosody.js
	test -f js/vrutta-db.js
	test -f js/kavya.js
	test -f js/main.js
	test -f js/word.js
	test -f js/learn.js
	test -f mcp/server.js
	test -f mcp/ghazal-engine.js
	test -f mcp/ghazal-guide.js
	@if command -v node >/dev/null 2>&1; then \
		node --check js/theme.js && \
		node --check js/prosody.js && \
		node --check js/vrutta-db.js && \
		node --check js/kavya.js && \
		node --check js/main.js && \
		node --check js/word.js && \
		node --check js/learn.js && \
		node --check mcp/ghazal-guide.js && \
		node --check mcp/ghazal-engine.js && \
		node --check mcp/server.js && \
		node tests/prosody.test.js && \
		node tests/kavya.test.js && \
		node tests/mcp.test.js; \
	fi
