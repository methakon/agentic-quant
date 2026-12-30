# Agentic Quant Desk — Open Agentic Website

**Built for the Cognizant Open Agentic Web Challenge (`cognizant-agenticweb.devpost.com`)**

A **paper-trading-only**, browser-executed **two-agent Open Agentic Website** conforming to the [`cognizant-ai-labs/agentic-web`](https://github.com/cognizant-ai-labs/agentic-web) Minimum Viable Specification (`7d00d2b`, Stage 1 `Result: PASS`, zero `FAIL`s). Visitors bring their own LLM key (Mozilla Otari or OpenRouter BYOK — zero publisher-funded API cost) while enjoying an instant zero-key quantitative workbench.

> **PAPER SANDBOX ONLY:** This site simulates options paper allocations strictly inside the browser. It does **not** place real-money orders, connect to live brokers, or store API keys server-side.

## What Sets It Apart
- **True 2-Agent Neuro SAN Network (`quant_desk.network.json`):**
  - **`quant_desk_assistant`** *(front agent)*: coordinates visitor requests, reads desk state, delegates risk checks, and stages/clears/commits paper orders.
  - **`policy_risk_analyst`** *(specialist sub-agent)*: read-only walk-forward OOS prior, Kelly sizing & cooldown analyst.
- **Working Stateless Cross-Origin Action Bridge (`bridge/bridge-actions.js`):**
  - Shares `get_site_state` and `evaluate_policy` with **every origin (`callerOrigins: ["*"]`)** using a pure DOM-free core (`quant-core.js`). Irreversible commits remain strictly local with mandatory browser confirmation.
- **Web Crypto SHA-256 Trust & Audit Ledger (`trust-badge.js`):**
  - `<quant-trust-badge>` verifies live SHA-256 fingerprints of `agent-manifest.json` and `quant_desk.network.json` in the browser.
  - Every committed paper allocation appends a **SHA-256 hash-chained receipt** with 1-click tamper detection.
- **Zero-Key Visual Quant Workbench:**
  - Inline SVG **OOS Log-Growth Bar Chart**, **Fee-Aware Kelly Curve**, structured Policy Decision Card, `localStorage` persistence, and 1-click multi-agent sample prompt chips.

## Verify & Run Locally
```bash
# Run automated unit + bridge + SHA-256 audit-chain tests (Node built-in test runner)
node --test tests/quant-core.test.mjs

# Rebuild / verify network & bridge artifacts
node ../agentic-web-ref/skills/agentify-website/scripts/build_network.mjs \
  ./quant_desk.hocon --manifest ./agent-manifest.json --check

# Serve locally with CORS headers
node ../agentic-web-ref/skills/agentify-website/scripts/serve_site.mjs . --host 127.0.0.1 --port 8189

# Run official Stage 1 conformance check
node ../agentic-web-ref/conformance/check_site.mjs http://127.0.0.1:8189/ --local-site --scripted-only
```

## License
MIT © 2026 Swarna Sekhar Dhar
