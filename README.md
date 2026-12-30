# Agentic Quant Desk — Open Agentic Website

**Built for the Cognizant Open Agentic Web Challenge (`cognizant-agenticweb.devpost.com`)**

A **paper-trading-only**, browser-executed **two-agent Open Agentic Website** conforming to the [`cognizant-ai-labs/agentic-web`](https://github.com/cognizant-ai-labs/agentic-web) Minimum Viable Specification. Visitors bring their own LLM key (Mozilla Otari or OpenRouter BYOK — zero publisher-funded API costs) and interact with walk-forward OOS option priors, Kelly log-growth sizing, cooldown gates, and reversible/confirmed paper order workflows.

> **PAPER SANDBOX ONLY:** This site simulates options paper allocations strictly inside the browser. It does **not** place real-money orders, connect to live brokers, or store user API keys server-side.

## Multi-Agent Network (`quant_desk.network.json`)
- **`quant_desk_assistant`** *(front agent)*: coordinates visitor requests, reads desk state, delegates risk checks, and executes staged/cleared/committed paper actions.
- **`policy_risk_analyst`** *(specialist sub-agent)*: evaluates walk-forward out-of-sample option priors, Kelly fraction sizing, and cooldown constraints (read-only — never commits orders).

### Registered Site Actions (`site-actions.js`)
| Action | Effect | Purpose |
|---|---|---|
| `get_site_state` | read | Inspect available option priors, paper capital, cooldowns, staged orders |
| `evaluate_policy` | read | Evaluate one option context (e.g. `NIFTY~CE~UP~DTE1`) for OOS & Kelly sizing |
| `stage_paper_order` | write | Stage simulated paper lots in browser memory |
| `clear_staged_orders` | write | Clear staged paper orders |
| `commit_paper_order` | **irreversible** | Commit staged allocation (triggers mandatory browser confirmation dialog) |

## Files
- `agent-manifest.json` — public capability & BYOK router manifest
- `quant_desk.hocon` / `quant_desk.network.json` — Neuro SAN-compatible 2-agent declarative network
- `runtime/` — unmodified browser runtime from `cognizant-ai-labs/agentic-web` (`7d00d2b`)
- `site-actions.js`, `site.js`, `script.js`, `index.html`, `styles.css`, `assistant.css`
- `bridge/`, `.well-known/`, `agent-mcp.json`, `links.json`, `.nojekyll` (preserves `.well-known/` on GitHub Pages)

## Rebuild & Self-Check
```bash
# Rebuild generated JSON/.well-known/bridge files from quant_desk.hocon
node ../agentic-web-ref/skills/agentify-website/scripts/build_network.mjs \
  ./quant_desk.hocon --manifest ./agent-manifest.json

# Serve locally with CORS headers
node ../agentic-web-ref/skills/agentify-website/scripts/serve_site.mjs . --host 127.0.0.1 --port 8189

# Run official Stage 1 conformance check
node ../agentic-web-ref/conformance/check_site.mjs http://127.0.0.1:8189/ --local-site --scripted-only
```

## License
MIT © 2026 Swarna Sekhar Dhar
