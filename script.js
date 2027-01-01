/**
 * QuantDeskPage — Open Agentic Web Quant Desk backed by chronological
 * walk-forward OOS validation, 30-minute cooldown recovery, fee-aware Kelly
 * log-wealth sizing, inline SVG analytics, and SHA-256 hash-chained receipts.
 */
import {
  CONTEXT_PRIORS,
  GENESIS_HASH,
  computeKellyCurve,
  computeReceiptHash,
  evaluateContext,
  findContext,
  publicContexts,
  verifyAuditChain,
} from "./quant-core.js";

const STORAGE_KEY = "agentic_quant_desk_state_v2";

class QuantDeskPage {
  constructor() {
    this.version = 1;
    this.availableFunds = 100000.0;
    this.selectedContext = "NIFTY~CE~UP~DTE1";
    this.elapsedCooldownMin = 35;
    this.stagedOrders = [];
    this.committedOrders = [];
    this.auditReceipts = [];
    this.lastChainCheck = null;
    this._restoreState();
    this.lastEvaluation = evaluateContext(this.selectedContext, this.availableFunds, this.elapsedCooldownMin);
  }

  _persistState() {
    if (typeof localStorage === "undefined") return;
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          version: this.version,
          availableFunds: this.availableFunds,
          selectedContext: this.selectedContext,
          elapsedCooldownMin: this.elapsedCooldownMin,
          stagedOrders: this.stagedOrders,
          committedOrders: this.committedOrders,
          auditReceipts: this.auditReceipts,
        })
      );
    } catch { /* ignore storage quota */ }
  }

  _restoreState() {
    if (typeof localStorage === "undefined") return;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const p = JSON.parse(raw);
      if (p && typeof p.version === "number" && Number.isFinite(p.availableFunds)) {
        this.version = p.version;
        this.availableFunds = p.availableFunds;
        this.selectedContext = findContext(p.selectedContext) ? p.selectedContext : "NIFTY~CE~UP~DTE1";
        this.elapsedCooldownMin = Number.isFinite(p.elapsedCooldownMin) ? p.elapsedCooldownMin : 35;
        this.stagedOrders = Array.isArray(p.stagedOrders) ? p.stagedOrders : [];
        this.committedOrders = Array.isArray(p.committedOrders) ? p.committedOrders : [];
        this.auditReceipts = Array.isArray(p.auditReceipts) ? p.auditReceipts : [];
      }
    } catch { /* ignore corrupt state */ }
  }

  resetSandbox() {
    this.version = 1;
    this.availableFunds = 100000.0;
    this.selectedContext = "NIFTY~CE~UP~DTE1";
    this.elapsedCooldownMin = 35;
    this.stagedOrders = [];
    this.committedOrders = [];
    this.auditReceipts = [];
    this.lastChainCheck = null;
    this.lastEvaluation = evaluateContext(this.selectedContext, this.availableFunds, this.elapsedCooldownMin);
    this._persistState();
    this.render();
    return { ok: true, version: this.version, availableFunds: this.availableFunds };
  }

  catalogIds() {
    return CONTEXT_PRIORS.map((c) => c.id);
  }

  getState() {
    return {
      version: this.version,
      mode: "PAPER_SANDBOX_ONLY",
      availableFunds: Number(this.availableFunds.toFixed(2)),
      selectedContext: this.selectedContext,
      elapsedCooldownMin: this.elapsedCooldownMin,
      contexts: publicContexts(),
      lastEvaluation: this.lastEvaluation,
      stagedOrders: this.stagedOrders.map((o) => ({ ...o })),
      committedOrders: this.committedOrders.map((o) => ({ ...o })),
      auditReceiptCount: this.auditReceipts.length,
      auditTipHash: this.auditReceipts.length ? this.auditReceipts[this.auditReceipts.length - 1].hash : GENESIS_HASH,
      unsupportedFeatures: [
        "Live real-money NSE/BSE order routing",
        "Production MySQL or live Upstox/Fyers broker credentials",
      ],
    };
  }

  evaluatePolicy(contextId, funds = this.availableFunds, elapsedMin = this.elapsedCooldownMin) {
    const res = evaluateContext(contextId, Number(funds), Number(elapsedMin));
    if (!res.ok) return res;
    this.selectedContext = contextId;
    this.elapsedCooldownMin = Number(elapsedMin);
    this.lastEvaluation = res;
    this._persistState();
    this.render();
    return { ok: true, evaluation: res, stateVersion: this.version };
  }

  stageOrder(contextId, lots, funds = this.availableFunds, elapsedMin = this.elapsedCooldownMin) {
    const ctx = findContext(contextId);
    if (!ctx) return { ok: false, reason: "UNKNOWN_CONTEXT", field: "context" };
    if (!Number.isInteger(lots) || lots < 1 || lots > 100) {
      return { ok: false, reason: "INVALID_LOTS", field: "lots" };
    }
    const evalRes = evaluateContext(contextId, Number(funds), Number(elapsedMin));
    if (!evalRes.ok) return evalRes;
    if (!evalRes.approved) {
      return { ok: false, reason: evalRes.reason, field: "context" };
    }
    if (lots > evalRes.lots) {
      return { ok: false, reason: `REQUESTED_LOTS_EXCEED_POLICY_MAX_${evalRes.lots}`, field: "lots" };
    }
    const qty = lots * ctx.lotSize;
    const estCost = Number((40 + qty * ctx.premium * 1.0014).toFixed(2));
    const totalStaged = this.stagedOrders.reduce((s, o) => s + o.commitment, 0);
    if (totalStaged + estCost > this.availableFunds) {
      return { ok: false, reason: "INSUFFICIENT_AVAILABLE_FUNDS_FOR_STAGED_BLOTTER", field: "lots" };
    }
    this.stagedOrders.push({
      id: `STG-${this.version}-${this.stagedOrders.length + 1}`,
      context: ctx.id,
      lots,
      quantity: qty,
      premium: ctx.premium,
      commitment: estCost,
      policyReason: evalRes.reason,
    });
    this.version += 1;
    this.lastEvaluation = evalRes;
    this._persistState();
    this.render();
    return { ok: true, version: this.version, stagedOrders: this.stagedOrders.map((o) => ({ ...o })) };
  }

  clearStaged() {
    this.stagedOrders = [];
    this.version += 1;
    this._persistState();
    this.render();
    return { ok: true, version: this.version, stagedOrders: [] };
  }

  checkCommit(expectedVersion) {
    if (this.stagedOrders.length === 0) {
      return { ok: false, reason: "NO_STAGED_PAPER_ORDERS", field: "expectedVersion" };
    }
    if (Number(expectedVersion) !== this.version) {
      return { ok: false, reason: "STALE_STATE_VERSION_RELOAD_STATE", field: "expectedVersion" };
    }
    const totalCommitment = Number(this.stagedOrders.reduce((s, o) => s + o.commitment, 0).toFixed(2));
    if (totalCommitment > this.availableFunds) {
      return { ok: false, reason: "INSUFFICIENT_FUNDS", field: "expectedVersion" };
    }
    return { ok: true, totalCommitment, count: this.stagedOrders.length, version: this.version };
  }

  async commitOrders(expectedVersion, traderNote = "") {
    const check = this.checkCommit(expectedVersion);
    if (!check.ok) return check;
    const batchId = `PAPER-${Date.now().toString(36).toUpperCase()}`;
    const note = String(traderNote || "").slice(0, 120);
    const committed = this.stagedOrders.map((o) => ({ ...o, batchId, traderNote: note }));
    this.availableFunds = Number((this.availableFunds - check.totalCommitment).toFixed(2));
    this.committedOrders.push(...committed);
    this.stagedOrders = [];
    this.version += 1;

    const prevHash = this.auditReceipts.length
      ? this.auditReceipts[this.auditReceipts.length - 1].hash
      : GENESIS_HASH;
    const receiptBase = {
      prevHash,
      batchId,
      committedAmount: check.totalCommitment,
      remainingFunds: this.availableFunds,
      version: this.version,
      orders: committed.map((o) => ({
        context: o.context,
        lots: o.lots,
        quantity: o.quantity,
        commitment: o.commitment,
      })),
      traderNote: note,
    };
    let receiptHash = "sha256-unavailable";
    if (globalThis.crypto && globalThis.crypto.subtle) {
      receiptHash = await computeReceiptHash(prevHash, receiptBase);
    }
    this.auditReceipts.push({ ...receiptBase, hash: receiptHash, ts: new Date().toISOString() });
    this.lastChainCheck = null;
    this._persistState();
    this.render();
    return {
      ok: true,
      batchId,
      committedCount: committed.length,
      committedAmount: check.totalCommitment,
      remainingFunds: this.availableFunds,
      version: this.version,
      receiptHash,
    };
  }

  async verifyReceipts() {
    if (!this.auditReceipts.length) {
      this.lastChainCheck = { valid: true, count: 0, note: "No committed receipts yet (genesis intact)." };
    } else {
      this.lastChainCheck = await verifyAuditChain(this.auditReceipts);
    }
    this.render();
    return this.lastChainCheck;
  }

  exportLedgerPayload() {
    return {
      schema: "agentic-quant-audit-ledger/v1",
      exportedAt: new Date().toISOString(),
      mode: "PAPER_SANDBOX_ONLY",
      genesisHash: GENESIS_HASH,
      tipHash: this.auditReceipts.length
        ? this.auditReceipts[this.auditReceipts.length - 1].hash
        : GENESIS_HASH,
      receipts: this.auditReceipts.map((r) => ({ ...r })),
    };
  }

  async simulateTamperCheck() {
    const sample = this.auditReceipts.length
      ? this.auditReceipts.map((r) => ({ ...r }))
      : [
          await (async () => {
            const base = {
              prevHash: GENESIS_HASH,
              batchId: "PAPER-DEMO",
              committedAmount: 2543.5,
              remainingFunds: 97456.5,
              version: 2,
              orders: [{ context: "NIFTY~CE~UP~DTE1", lots: 1, quantity: 25, commitment: 2543.5 }],
              traderNote: "tamper self-test",
            };
            return { ...base, hash: await computeReceiptHash(GENESIS_HASH, base) };
          })(),
        ];
    sample[0] = { ...sample[0], committedAmount: Number((sample[0].committedAmount + 0.01).toFixed(2)) };
    const result = await verifyAuditChain(sample);
    this.lastChainCheck = {
      ...result,
      simulatedTamper: true,
    };
    this.render();
    return this.lastChainCheck;
  }

  _renderOosChart() {
    const svg = document.getElementById("oosChart");
    if (!svg) return;
    const w = 520;
    const h = 190;
    const maxG = Math.max(0.05, ...CONTEXT_PRIORS.map((c) => Math.max(0, c.oosGrowth)));
    const rowH = 26;
    const padL = 165;
    const barW = w - padL - 70;
    svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
    svg.innerHTML = CONTEXT_PRIORS.map((c, i) => {
      const y = 14 + i * rowH;
      const bw = Math.max(2, (Math.max(0, c.oosGrowth) / maxG) * barW);
      const color = c.activated ? (c.id === this.selectedContext ? "#22d3ee" : "#0284c7") : "#fbbf24";
      return `<g>
        <text x="6" y="${y + 14}" fill="#cbd5e1" font-size="11" font-family="ui-monospace, monospace">${c.id}</text>
        <rect x="${padL}" y="${y + 3}" width="${barW}" height="14" rx="4" fill="#0b1324" />
        <rect x="${padL}" y="${y + 3}" width="${c.activated ? bw.toFixed(1) : 4}" height="14" rx="4" fill="${color}" />
        <text x="${padL + barW + 8}" y="${y + 14}" fill="${c.activated ? "#e2e8f0" : "#fbbf24"}" font-size="11" font-family="ui-monospace, monospace">${c.activated ? c.oosGrowth.toFixed(4) : "BLOCK"}</text>
      </g>`;
    }).join("");
  }

  _renderKellyChart() {
    const svg = document.getElementById("kellyChart");
    if (!svg) return;
    const ctx = findContext(this.selectedContext);
    if (!ctx) return;
    const pts = computeKellyCurve(this.availableFunds, ctx.premium, ctx.lotSize, ctx.returns, 18);
    const w = 520;
    const h = 190;
    const pad = 34;
    svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
    if (!pts.length) {
      svg.innerHTML = `<text x="20" y="95" fill="#94a3b8" font-size="12">Insufficient funds for Kelly curve</text>`;
      return;
    }
    const vals = pts.map((p) => p.logGrowth);
    const minY = Math.min(0, ...vals);
    const maxY = Math.max(0.005, ...vals);
    const maxX = Math.max(1, pts[pts.length - 1].lots);
    const sx = (lots) => pad + (lots / maxX) * (w - pad * 2);
    const sy = (g) => h - pad - ((g - minY) / (maxY - minY || 1)) * (h - pad * 2);
    const path = pts.map((p, i) => `${i === 0 ? "M" : "L"}${sx(p.lots).toFixed(1)},${sy(p.logGrowth).toFixed(1)}`).join(" ");
    const zeroY = sy(0);
    const optLots = this.lastEvaluation?.approved ? this.lastEvaluation.lots : 0;
    const optG = this.lastEvaluation?.expectedLogGrowth ?? 0;
    const marker = optLots > 0
      ? `<circle cx="${sx(optLots).toFixed(1)}" cy="${sy(optG).toFixed(1)}" r="5.5" fill="#22d3ee" stroke="#060a12" stroke-width="2" />
         <text x="${Math.min(w - 110, sx(optLots) + 8).toFixed(1)}" y="${Math.max(18, sy(optG) - 8).toFixed(1)}" fill="#22d3ee" font-size="11" font-family="ui-monospace, monospace">Opt: ${optLots}L</text>`
      : "";
    svg.innerHTML = `
      <line x1="${pad}" y1="${zeroY.toFixed(1)}" x2="${w - pad}" y2="${zeroY.toFixed(1)}" stroke="#334155" stroke-dasharray="4,3" />
      <path d="${path}" fill="none" stroke="${ctx.activated ? "#22d3ee" : "#fbbf24"}" stroke-width="2.5" />
      ${marker}
      <text x="6" y="${pad}" fill="#94a3b8" font-size="10" font-family="ui-monospace, monospace">${(maxY * 100).toFixed(1)}%</text>
      <text x="6" y="${zeroY + 3}" fill="#94a3b8" font-size="10" font-family="ui-monospace, monospace">0%</text>
      <text x="${w / 2 - 42}" y="${h - 8}" fill="#94a3b8" font-size="10" font-family="ui-monospace, monospace">Lots (max ${maxX}L)</text>`;
  }

  render() {
    if (typeof document === "undefined") return;
    const fundsEl = document.getElementById("fundsVal");
    const verEl = document.getElementById("verVal");
    const receiptCountEl = document.getElementById("receiptCountVal");
    const tbl = document.getElementById("priorsBody");
    const blotter = document.getElementById("blotterBody");
    const evalCard = document.getElementById("evalCard");
    const auditBody = document.getElementById("auditBody");
    const auditStatus = document.getElementById("auditStatus");
    if (fundsEl) fundsEl.textContent = `₹${this.availableFunds.toFixed(2)}`;
    if (verEl) verEl.textContent = `v${this.version}`;
    if (receiptCountEl) receiptCountEl.textContent = String(this.auditReceipts.length);

    if (tbl) {
      tbl.innerHTML = CONTEXT_PRIORS.map((c) => {
        const badge = c.activated
          ? `<span class="badge ok">OOS ACTIVATED</span>`
          : `<span class="badge warn">COOLDOWN GATE</span>`;
        const selCls = c.id === this.selectedContext ? ` class="row-selected"` : "";
        return `<tr${selCls}>
          <td><code>${c.id}</code></td>
          <td>${c.samples}</td>
          <td>${c.oosTrades}</td>
          <td>${c.oosGrowth.toFixed(5)}</td>
          <td>${badge}</td>
          <td><button class="btn-sm" data-ctx="${c.id}">Select</button></td>
        </tr>`;
      }).join("");
      tbl.querySelectorAll("button[data-ctx]").forEach((btn) => {
        btn.onclick = () => {
          const sel = document.getElementById("ctxSelect");
          if (sel) sel.value = btn.dataset.ctx;
          this.evaluatePolicy(btn.dataset.ctx, this.availableFunds, this.elapsedCooldownMin);
        };
      });
    }

    if (evalCard && this.lastEvaluation) {
      const e = this.lastEvaluation;
      const verdictCls = e.approved ? (e.exploratory ? "warn" : "ok") : "danger";
      const verdictTxt = e.approved ? (e.exploratory ? "EXPLORATORY 1-LOT" : "ALLOW · KELLY OPT") : "BLOCKED";
      evalCard.innerHTML = `
        <div class="eval-grid">
          <div><span class="ev-k">Verdict</span><strong class="badge ${verdictCls}">${verdictTxt}</strong></div>
          <div><span class="ev-k">Context</span><code>${e.context}</code></div>
          <div><span class="ev-k">Optimal / Max Lots</span><strong>${e.lots}L / ${e.maxLots ?? 0}L (${e.quantity} qty)</strong></div>
          <div><span class="ev-k">Commitment</span><strong>₹${Number(e.commitment || 0).toFixed(2)}</strong></div>
          <div><span class="ev-k">Fee Drag</span><strong>₹${Number(e.feeDrag || 0).toFixed(2)}</strong></div>
          <div><span class="ev-k">Cooldown</span><strong>${e.elapsedMin}m / ${e.cooldownRequiredMin ?? 30}m</strong></div>
        </div>
        <div class="ev-reason">${e.reason}</div>`;
    }

    if (blotter) {
      if (this.stagedOrders.length === 0 && this.committedOrders.length === 0) {
        blotter.innerHTML = `<tr><td colspan="5" style="color:#94a3b8">No staged or committed paper orders yet.</td></tr>`;
      } else {
        const sRows = this.stagedOrders.map((o) => `<tr><td>${o.id}</td><td><code>${o.context}</code></td><td>${o.quantity} (${o.lots}L)</td><td>₹${o.commitment}</td><td><span class="badge cyan">STAGED</span></td></tr>`);
        const cRows = this.committedOrders.map((o) => `<tr><td>${o.batchId}</td><td><code>${o.context}</code></td><td>${o.quantity} (${o.lots}L)</td><td>₹${o.commitment}</td><td><span class="badge ok">COMMITTED</span></td></tr>`);
        blotter.innerHTML = [...sRows, ...cRows].join("");
      }
    }

    if (auditBody) {
      if (!this.auditReceipts.length) {
        auditBody.innerHTML = `<tr><td colspan="4" style="color:#94a3b8">Commit a staged paper allocation to mint a SHA-256 hash-chained receipt.</td></tr>`;
      } else {
        auditBody.innerHTML = this.auditReceipts.map((r, i) => `
          <tr>
            <td>#${i + 1} · <code>${r.batchId}</code></td>
            <td>₹${Number(r.committedAmount).toFixed(2)}</td>
            <td title="${r.prevHash}"><code>${r.prevHash.slice(0, 10)}…</code></td>
            <td title="${r.hash}"><code>${r.hash.slice(0, 14)}…</code></td>
          </tr>`).join("");
      }
    }
    if (auditStatus && this.lastChainCheck) {
      if (this.lastChainCheck.simulatedTamper && !this.lastChainCheck.valid) {
        auditStatus.textContent = `Tamper test PASSED: simulated +₹0.01 edit caught at #${this.lastChainCheck.brokenAt + 1} (${this.lastChainCheck.reason}). Real ledger untouched.`;
        auditStatus.className = "audit-ok";
      } else {
        auditStatus.textContent = this.lastChainCheck.valid
          ? `Chain VALID (${this.lastChainCheck.count} receipt(s) verified via Web Crypto SHA-256)`
          : `TAMPER DETECTED at #${this.lastChainCheck.brokenAt + 1}: ${this.lastChainCheck.reason}`;
        auditStatus.className = this.lastChainCheck.valid ? "audit-ok" : "audit-bad";
      }
    }

    this._renderOosChart();
    this._renderKellyChart();
  }
}

export const App = { page: new QuantDeskPage() };

if (typeof document !== "undefined") {
  window.addEventListener("DOMContentLoaded", () => {
    const sel = document.getElementById("ctxSelect");
    if (sel) {
      sel.innerHTML = CONTEXT_PRIORS.map((c) => `<option value="${c.id}">${c.id}</option>`).join("");
      sel.value = App.page.selectedContext;
    }
    const cdIn = document.getElementById("cdInput");
    if (cdIn) cdIn.value = String(App.page.elapsedCooldownMin);

    document.getElementById("btnEval")?.addEventListener("click", () => {
      const c = document.getElementById("ctxSelect")?.value || App.page.selectedContext;
      const cd = Number(document.getElementById("cdInput")?.value ?? 35);
      App.page.evaluatePolicy(c, App.page.availableFunds, cd);
    });
    document.getElementById("btnStage")?.addEventListener("click", () => {
      const c = document.getElementById("ctxSelect")?.value || App.page.selectedContext;
      const lots = Number(document.getElementById("lotsInput")?.value ?? 1);
      const cd = Number(document.getElementById("cdInput")?.value ?? 35);
      const res = App.page.stageOrder(c, lots, App.page.availableFunds, cd);
      if (!res.ok) alert(`Refused: ${res.reason}`);
    });
    document.getElementById("btnClear")?.addEventListener("click", () => App.page.clearStaged());
    document.getElementById("btnCommit")?.addEventListener("click", async () => {
      const res = await App.page.commitOrders(App.page.version, "Manual desk execution");
      if (!res.ok) alert(`Refused: ${res.reason}`);
    });
    document.getElementById("btnVerifyChain")?.addEventListener("click", () => App.page.verifyReceipts());
    document.getElementById("btnTamperTest")?.addEventListener("click", () => App.page.simulateTamperCheck());
    document.getElementById("btnExportLedger")?.addEventListener("click", () => {
      const payload = JSON.stringify(App.page.exportLedgerPayload(), null, 2);
      const blob = new Blob([payload], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "agentic-quant-audit-ledger.json";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    });
    document.getElementById("btnResetSandbox")?.addEventListener("click", () => {
      if (confirm("Reset paper sandbox wallet, blotter, and SHA-256 receipts?")) {
        App.page.resetSandbox();
      }
    });

    // Copy sample prompt chips to clipboard or populate chat input if present
    document.querySelectorAll(".prompt-chip").forEach((chip) => {
      chip.addEventListener("click", async () => {
        const text = chip.dataset.prompt || chip.textContent.trim();
        const chatBox = document.querySelector("#agent-app textarea, #agent-app input[type='text']");
        if (chatBox) {
          chatBox.value = text;
          chatBox.dispatchEvent(new Event("input", { bubbles: true }));
          chatBox.focus();
        }
        try { await navigator.clipboard.writeText(text); } catch { /* ignore */ }
      });
    });

    App.page.render();
  });
}
