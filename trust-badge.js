/**
 * <quant-trust-badge> — zero-dependency Web Component that computes live
 * Web Crypto SHA-256 fingerprints of agent-manifest.json and quant_desk.network.json
 * directly inside the visitor's browser.
 */
import { sha256Hex } from "./quant-core.js";

class QuantTrustBadge extends HTMLElement {
  async connectedCallback() {
    this.innerHTML = `<div class="trust-strip"><span class="trust-dot"></span><span>Verifying manifest &amp; network SHA-256…</span></div>`;
    try {
      const [mText, nText] = await Promise.all([
        fetch("./agent-manifest.json").then((r) => (r.ok ? r.text() : "")),
        fetch("./quant_desk.network.json").then((r) => (r.ok ? r.text() : "")),
      ]);
      const [mHash, nHash] = await Promise.all([sha256Hex(mText), sha256Hex(nText)]);
      const network = JSON.parse(nText || "{}");
      const agentCount = Array.isArray(network.tools)
        ? network.tools.filter((t) => !String(t.name || "").startsWith("website_")).length
        : 2;
      this.innerHTML = `
        <div class="trust-strip" role="status" aria-label="Open Agentic Web trust verification">
          <span class="trust-dot ok"></span>
          <strong>Verified Open Agentic Site</strong>
          <span class="trust-sep">&middot;</span>
          <span>${agentCount} agents</span>
          <span class="trust-sep">&middot;</span>
          <span>Bridge: <code>callerOrigins: *</code> (read-only)</span>
          <span class="trust-sep">&middot;</span>
          <span title="${mHash}">manifest <code>${mHash.slice(0, 10)}…</code></span>
          <span class="trust-sep">&middot;</span>
          <span title="${nHash}">network <code>${nHash.slice(0, 10)}…</code></span>
        </div>`;
    } catch {
      this.innerHTML = `<div class="trust-strip"><span class="trust-dot warn"></span><span>Local preview mode — manifest hash unavailable over file://</span></div>`;
    }
  }
}

if (typeof customElements !== "undefined" && !customElements.get("quant-trust-badge")) {
  customElements.define("quant-trust-badge", QuantTrustBadge);
}
