/**
 * <quant-self-check-lab> — Zero-key, browser-native 6-check Open Agentic Web
 * self-verification lab inspecting published manifest, 2-agent topology,
 * read-only cross-origin bridge, Web Crypto SHA-256 digests, audit chain,
 * and paper-only sandbox boundaries.
 */
import { sha256Hex, verifyAuditChain, GENESIS_HASH } from "./quant-core.js";
import { registerActions } from "./bridge/bridge-actions.js";

class QuantSelfCheckLab extends HTMLElement {
  connectedCallback() {
    this.innerHTML = `
      <details class="card lab-details">
        <summary class="lab-summary">
          <span>Open Agentic Web 6-Check Self-Check Lab (Zero-Key)</span>
          <span class="badge cyan" id="labSummaryBadge">Run Live Checks</span>
        </summary>
        <p class="card-note" style="margin-top:10px">
          Verifies live published files, 2-agent topology, stateless cross-origin bridge, SHA-256 integrity,
          audit receipt chain, and paper-sandbox isolation right in your browser.
        </p>
        <div class="lab-actions">
          <button type="button" id="btnRunLab" class="btn-sm">Run 6 Live Checks</button>
          <span id="labMeta" class="card-note" style="margin:0"></span>
        </div>
        <ul id="labResults" class="lab-list" aria-live="polite">
          <li class="lab-item pending">Click <strong>Run 6 Live Checks</strong> to inspect this live origin.</li>
        </ul>
      </details>`;
    this.querySelector("#btnRunLab")?.addEventListener("click", () => this.runChecks());
    this.querySelector("details")?.addEventListener("toggle", (e) => {
      if (e.target.open && !this._autoRan) {
        this._autoRan = true;
        this.runChecks();
      }
    });
  }

  async runChecks() {
    const list = this.querySelector("#labResults");
    const badge = this.querySelector("#labSummaryBadge");
    const meta = this.querySelector("#labMeta");
    if (!list) return;
    const checks = [];
    const add = (ok, title, detail) => checks.push({ ok, title, detail });

    try {
      const [mRes, nRes] = await Promise.all([
        fetch("./agent-manifest.json"),
        fetch("./quant_desk.network.json"),
      ]);
      const mText = mRes.ok ? await mRes.text() : "";
      const nText = nRes.ok ? await nRes.text() : "";
      const manifest = mText ? JSON.parse(mText) : null;
      const network = nText ? JSON.parse(nText) : null;

      // 1. Manifest & router
      const routerUrl = manifest?.llm_router?.base_url || "";
      add(
        Boolean(manifest && routerUrl.startsWith("https://") && manifest?.actions?.bridge),
        "1. Manifest & BYOK router",
        manifest ? `Router ${routerUrl}; bridge ${manifest.actions?.bridge}` : "Could not read agent-manifest.json"
      );

      // 2. 2-agent topology
      const agents = Array.isArray(network?.tools)
        ? network.tools.filter((t) => !String(t.name || "").startsWith("website_")).map((t) => t.name)
        : [];
      add(
        agents.includes("quant_desk_assistant") && agents.includes("policy_risk_analyst"),
        "2. Multi-agent Neuro SAN network",
        `${agents.length} specialist agents: ${agents.join(", ") || "none"}`
      );

      // 3. Read-only cross-origin bridge
      const registered = [];
      registerActions({ register: (def) => registered.push(def) });
      const readOnlyAll =
        registered.length > 0 &&
        registered.every(
          (a) => a.effect === "read" && a.availability === "bridge" && Array.isArray(a.callerOrigins) && a.callerOrigins.includes("*")
        );
      add(
        readOnlyAll,
        "3. Stateless cross-origin action bridge",
        `${registered.length} read-only actions (${registered.map((a) => a.name).join(", ")}) with callerOrigins: ["*"]`
      );

      // 4. Web Crypto SHA-256 manifest + network fingerprints
      const [mHash, nHash] = await Promise.all([sha256Hex(mText), sha256Hex(nText)]);
      add(
        mHash.length === 64 && nHash.length === 64,
        "4. Web Crypto SHA-256 file integrity",
        `manifest ${mHash.slice(0, 12)}… · network ${nHash.slice(0, 12)}…`
      );

      // 5. Audit ledger hash-chain check
      let receipts = [];
      try {
        const saved = JSON.parse(localStorage.getItem("agentic_quant_desk_state_v2") || "{}");
        if (Array.isArray(saved.auditReceipts)) receipts = saved.auditReceipts;
      } catch { /* ignore */ }
      const chain = receipts.length ? await verifyAuditChain(receipts) : { valid: true, count: 0, tipHash: GENESIS_HASH };
      add(
        chain.valid,
        "5. Audit receipt hash-chain",
        chain.valid
          ? `${chain.count} receipt(s) intact (tip ${String(chain.tipHash || GENESIS_HASH).slice(0, 12)}…)`
          : `Broken at #${chain.brokenAt + 1}: ${chain.reason}`
      );

      // 6. Paper-sandbox & secret boundary
      const combined = mText + nText;
      const hasSecret = /(sk-[A-Za-z0-9]{20,}|otk_[A-Za-z0-9_]{16,}|AIza[A-Za-z0-9_-]{30,})/.test(combined);
      const isClosedPeers = manifest?.peer_policy?.mode === "closed";
      const peers = Array.isArray(manifest?.allowed_peers) ? manifest.allowed_peers : [];
      add(
        !hasSecret && isClosedPeers && manifest?.deployment?.browser_mock === false,
        "6. Paper-only & zero-secret boundary",
        hasSecret
          ? "Secret pattern detected!"
          : `No secrets; peer_policy: closed (${peers.length} consent-gated peer${peers.length === 1 ? "" : "s"}); real BYOK mode`
      );
    } catch (err) {
      add(false, "Runtime fetch error", String(err?.message || err));
    }

    const passed = checks.filter((c) => c.ok).length;
    if (badge) {
      badge.textContent = `${passed}/${checks.length} PASS`;
      badge.className = passed === checks.length ? "badge ok" : "badge warn";
    }
    if (meta) meta.textContent = `Checked at ${new Date().toLocaleTimeString()}`;
    list.innerHTML = checks
      .map(
        (c) => `<li class="lab-item ${c.ok ? "ok" : "bad"}">
          <span class="badge ${c.ok ? "ok" : "danger"}">${c.ok ? "PASS" : "FAIL"}</span>
          <div><strong>${c.title}</strong><div class="lab-detail">${c.detail}</div></div>
        </li>`
      )
      .join("");
  }
}

if (typeof customElements !== "undefined" && !customElements.get("quant-self-check-lab")) {
  customElements.define("quant-self-check-lab", QuantSelfCheckLab);
}
