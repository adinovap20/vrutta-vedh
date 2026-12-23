HOST ?= 127.0.0.1
PORT ?= 8000

.PHONY: help serve check

help:
	@echo "Available targets:"
	@echo "  make serve  - Serve site locally at http://$(HOST):$(PORT)"
	@echo "  make check  - Verify required files and JS syntax"

serve:
	python3 -m http.server $(PORT) --bind $(HOST)

check:
	test -f index.html
	test -f css/styles.css
	test -f js/main.js
	@if command -v node >/dev/null 2>&1; then node --check js/main.js; fi
