# Agentic Quant Desk — Open Agentic Website

[![CI](https://github.com/methakon/agentic-quant/actions/workflows/ci.yml/badge.svg)](https://github.com/methakon/agentic-quant/actions/workflows/ci.yml)

**Built for the Cognizant Open Agentic Web Challenge (`cognizant-agenticweb.devpost.com`)**

- **Live Demo (HTTPS):** https://methakon.github.io/agentic-quant/
- **Network Manifest:** https://methakon.github.io/agentic-quant/quant_desk.network.json
- **Agent Manifest:** https://methakon.github.io/agentic-quant/agent-manifest.json
- **Cross-Origin Bridge:** https://methakon.github.io/agentic-quant/bridge/action-bridge.html
- **Source Code:** https://github.com/methakon/agentic-quant

A **paper-trading-only**, browser-executed **two-agent Open Agentic Website** conforming to the [`cognizant-ai-labs/agentic-web`](https://github.com/cognizant-ai-labs/agentic-web) Minimum Viable Specification (`7d00d2b`). Live HTTPS Stage 1 conformance (`--scripted-only`): **`Result: PASS`** (`S1, S2, M1–M5, L1, N1–N12, F1, R1, P1, P3, P4, P6` — zero warnings/errors).

## Quickstart (Free, No Credit Card Needed)
1. Open **https://methakon.github.io/agentic-quant/** — the zero-key SVG analytics workbench, Fractional Kelly & stress sliders, Policy Evaluator, custom CSV analyzer, and Self-Check Lab work instantly.
2. Scroll to **Ask Agentic Quant Desk** → open **`⚙ AI model settings`**.
3. Click **`Connect with OpenRouter`** to sign in and auto-configure the free **`google/gemma-4-31b-it:free`** model (20 req/min, 50 req/day, `$0`), **or** paste your own Mozilla Otari / OpenAI-compatible key.
4. Click any 1-click sample prompt chip to watch `quant_desk_assistant` delegate risk checks to `policy_risk_analyst`, ask **Agent Customs** across origins (after consent card), stage paper lots, or open the mandatory confirmation dialog before committing.

> **PAPER SANDBOX ONLY:** This site simulates options paper allocations strictly inside the browser. It does **not** place real-money orders, connect to live brokers, or store API keys server-side.

## What Sets It Apart
- **True 2-Agent Neuro SAN Network + Live Cross-Origin Peer Composition (`quant_desk.network.json`):**
  - **`quant_desk_assistant`** *(front agent)*: coordinates visitor requests, reads desk state, delegates risk checks, stages/clears/commits paper orders, and calls **[Agent Customs](https://montbaga.github.io/agent-customs/)** across origins after visitor consent (`allowed_peers: ["https://montbaga.github.io"]`).
  - **`policy_risk_analyst`** *(specialist sub-agent)*: read-only walk-forward OOS prior, Kelly sizing & cooldown analyst.
- **Working Stateless Cross-Origin Action Bridge (`bridge/bridge-actions.js`):**
  - Shares `get_site_state` and `evaluate_policy` with **every origin (`callerOrigins: ["*"]`)** using a pure DOM-free core (`quant-core.js`). Irreversible commits remain strictly local with mandatory browser confirmation.
- **Web Crypto SHA-256 + ECDSA P-256 Trust & Audit Ledger (`trust-badge.js` + `kit/verify-receipt.mjs`):**
  - `<quant-trust-badge>` verifies live SHA-256 fingerprints of `agent-manifest.json` and `quant_desk.network.json` in the browser.
  - Every committed paper allocation appends a **SHA-256 hash-chained receipt** with 1-click **Verify Chain**, **Simulate 1-Byte Tamper**, **Export Signed JSON (ECDSA P-256)**, and offline CLI verification (`node kit/verify-receipt.mjs ledger.json`).
- **Zero-Key Visual Quant Workbench & 6-Check Self-Check Lab (`self-check-lab.js`):**
  - Inline SVG **OOS Log-Growth Bar Chart**, **Fee-Aware Kelly Curve**, **Fractional Kelly** (`0.25× / 0.5× / 1.0×`), **Return Haircut & Fee/Slippage Stress Sliders**, **Portfolio Exposure Bar**, **Local CSV/JSON Return Series Analyzer**, `localStorage` persistence, and an expandable **Open Agentic Web 6-Check Self-Check Lab**.

## Call This Desk From Your Agent (1-Minute Integration)
Any Open Agentic Website can call `Agentic Quant Desk`'s public read-only policy evaluator (`get_site_state` & `evaluate_policy`, `callerOrigins: ["*"]`) after a visitor consent card:

```json
// In your agent-manifest.json:
"allowed_peers": ["https://methakon.github.io"]

// In your .hocon file:
"link_labels": {
  "https://methakon.github.io/agentic-quant/quant_desk": "Agentic Quant Desk"
}
// Add "https://methakon.github.io/agentic-quant/quant_desk" to your agent's tools list.
```

You can also embed the zero-dependency trust badge on any page sharing the same manifest files:
```html
<script type="module" src="https://methakon.github.io/agentic-quant/trust-badge.js"></script>
<quant-trust-badge></quant-trust-badge>
```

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
