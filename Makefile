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
	@if command -v node >/dev/null 2>&1; then \
		node --check js/theme.js && \
		node --check js/prosody.js && \
		node --check js/vrutta-db.js && \
		node --check js/kavya.js && \
		node --check js/main.js && \
		node --check js/word.js && \
		node --check js/learn.js && \
		node tests/prosody.test.js && \
		node tests/kavya.test.js; \
	fi
