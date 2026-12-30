/**
 * QuantDeskPage — Open Agentic Web Quant Desk backed by cpp-trading-agent's
 * chronological walk-forward OOS validation and fee-aware Kelly log-growth sizing.
 */
const CONTEXT_PRIORS = [
  {
    id: "NIFTY~CE~UP~DTE1",
    underlying: "NIFTY",
    optionType: "CE",
    regime: "UP",
    dte: 1,
    lotSize: 25,
    premium: 100.0,
    samples: 48,
    oosTrades: 44,
    oosGrowth: 0.10503,
    activated: true,
    returns: [0.18, 0.22, 0.15, 0.25, 0.20, 0.24, 0.12, 0.16, -0.05, 0.19, 0.14, 0.21],
  },
  {
    id: "NIFTY~PE~DOWN~DTE1",
    underlying: "NIFTY",
    optionType: "PE",
    regime: "DOWN",
    dte: 1,
    lotSize: 25,
    premium: 100.0,
    samples: 48,
    oosTrades: 44,
    oosGrowth: 0.09829,
    activated: true,
    returns: [0.16, 0.19, 0.11, 0.21, 0.15, 0.18, -0.04, 0.14, 0.17, 0.13, 0.20, 0.12],
  },
  {
    id: "BANKNIFTY~CE~UP~DTE2",
    underlying: "BANKNIFTY",
    optionType: "CE",
    regime: "UP",
    dte: 2,
    lotSize: 25,
    premium: 100.0,
    samples: 40,
    oosTrades: 36,
    oosGrowth: 0.06521,
    activated: true,
    returns: [0.14, 0.12, 0.09, 0.17, 0.11, 0.15, -0.06, 0.13, 0.10, 0.16],
  },
  {
    id: "BANKNIFTY~PE~DOWN~DTE2",
    underlying: "BANKNIFTY",
    optionType: "PE",
    regime: "DOWN",
    dte: 2,
    lotSize: 25,
    premium: 100.0,
    samples: 40,
    oosTrades: 36,
    oosGrowth: 0.07494,
    activated: true,
    returns: [0.15, 0.11, 0.13, 0.18, 0.10, 0.14, -0.05, 0.12, 0.16, 0.11],
  },
  {
    id: "SENSEX~CE~UP~DTE0",
    underlying: "SENSEX",
    optionType: "CE",
    regime: "UP",
    dte: 0,
    lotSize: 25,
    premium: 100.0,
    samples: 36,
    oosTrades: 30,
    oosGrowth: 0.01750,
    activated: true,
    returns: [0.10, 0.08, 0.12, 0.09, 0.11, 0.07, -0.08, 0.10, 0.09, 0.11],
  },
  {
    id: "NIFTY~CE~FLAT~DTE1",
    underlying: "NIFTY",
    optionType: "CE",
    regime: "FLAT",
    dte: 1,
    lotSize: 25,
    premium: 100.0,
    samples: 28,
    oosTrades: 0,
    oosGrowth: 0.0,
    activated: false,
    returns: [-0.05, -0.08, -0.03, -0.06, 0.01, -0.04, -0.07, -0.02],
  },
];

function allocatePolicy(wallet, price, lotSize, returns, modelValidated, elapsedMin) {
  const fixed = 40.0;
  const rate = 0.0007;
  const unit = price * (1 + 2 * rate);
  let maxLots = Math.floor((wallet - fixed) / unit / lotSize);
  if (maxLots > 0 && fixed + maxLots * lotSize * unit >= wallet) maxLots -= 1;
  if (maxLots < 1) {
    return { approved: false, exploratory: false, lots: 0, quantity: 0, commitment: 0, reason: "INSUFFICIENT_FUNDS" };
  }
  const nets = returns.map((r) => r * price - price * rate - price * (1 + r) * rate);
  const score = (lots) => {
    const q = lots * lotSize;
    let mean = 0;
    for (const s of nets) {
      const w = wallet + q * s - fixed;
      if (w <= 0) return -Infinity;
      mean += Math.log(w / wallet) / nets.length;
    }
    return mean;
  };
  const exploratory = !modelValidated || nets.length < 2;
  if (exploratory && nets.length >= 2 && !(score(1) > 0)) {
    if (elapsedMin >= 30) {
      return {
        approved: true,
        exploratory: true,
        lots: 1,
        quantity: lotSize,
        commitment: Number((fixed + lotSize * unit).toFixed(2)),
        reason: "EXPLORATORY_PAPER: cooldown re-exploration after prior nonpositive evidence",
      };
    }
    return { approved: false, exploratory: true, lots: 0, quantity: 0, commitment: 0, reason: "NONPOSITIVE_PROVISIONAL_EVIDENCE" };
  }
  let lots = 1;
  if (!exploratory) {
    let lo = 1;
    let hi = maxLots;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (score(mid + 1) > score(mid)) lo = mid + 1;
      else hi = mid;
    }
    lots = lo;
    if (!(score(lots) > 0)) {
      return { approved: false, exploratory: false, lots: 0, quantity: 0, commitment: 0, reason: "NONPOSITIVE_EMPIRICAL_LOG_GROWTH" };
    }
  }
  return {
    approved: true,
    exploratory,
    lots,
    quantity: lots * lotSize,
    commitment: Number((fixed + lots * lotSize * unit).toFixed(2)),
    reason: exploratory
      ? "EXPLORATORY_PAPER: provisional 1-lot"
      : "EMPIRICAL_LOG_GROWTH: OOS-validated Kelly log-wealth optimum",
  };
}

class QuantDeskPage {
  constructor() {
    this.version = 1;
    this.availableFunds = 100000.0;
    this.selectedContext = "NIFTY~CE~UP~DTE1";
    this.elapsedCooldownMin = 35;
    this.stagedOrders = [];
    this.committedOrders = [];
    this.lastEvaluation = this._evalInternal(this.selectedContext, this.availableFunds, this.elapsedCooldownMin);
  }

  catalogIds() {
    return CONTEXT_PRIORS.map((c) => c.id);
  }

  _findContext(id) {
    return CONTEXT_PRIORS.find((c) => c.id === id) || null;
  }

  _evalInternal(contextId, funds, elapsedMin) {
    const ctx = this._findContext(contextId);
    if (!ctx) return { ok: false, reason: "UNKNOWN_CONTEXT", field: "context" };
    if (!Number.isFinite(funds) || funds <= 0) return { ok: false, reason: "INVALID_FUNDS", field: "funds" };
    if (!Number.isFinite(elapsedMin) || elapsedMin < 0) return { ok: false, reason: "INVALID_COOLDOWN", field: "elapsedMin" };
    const alloc = allocatePolicy(funds, ctx.premium, ctx.lotSize, ctx.returns, ctx.activated, elapsedMin);
    return {
      ok: true,
      context: ctx.id,
      funds,
      elapsedMin,
      oosActivated: ctx.activated,
      oosTrades: ctx.oosTrades,
      oosGrowth: ctx.oosGrowth,
      ...alloc,
    };
  }

  getState() {
    return {
      version: this.version,
      mode: "PAPER_SANDBOX_ONLY",
      availableFunds: Number(this.availableFunds.toFixed(2)),
      selectedContext: this.selectedContext,
      elapsedCooldownMin: this.elapsedCooldownMin,
      contexts: CONTEXT_PRIORS.map((c) => ({
        id: c.id,
        underlying: c.underlying,
        optionType: c.optionType,
        regime: c.regime,
        dte: c.dte,
        lotSize: c.lotSize,
        premium: c.premium,
        samples: c.samples,
        oosTrades: c.oosTrades,
        oosGrowth: c.oosGrowth,
        activated: c.activated,
      })),
      lastEvaluation: this.lastEvaluation,
      stagedOrders: this.stagedOrders.map((o) => ({ ...o })),
      committedOrders: this.committedOrders.map((o) => ({ ...o })),
      unsupportedFeatures: [
        "Live real-money NSE/BSE order routing",
        "Production MySQL or live Upstox/Fyers broker credentials",
      ],
    };
  }

  evaluatePolicy(contextId, funds = this.availableFunds, elapsedMin = this.elapsedCooldownMin) {
    const res = this._evalInternal(contextId, Number(funds), Number(elapsedMin));
    if (!res.ok) return res;
    this.selectedContext = contextId;
    this.elapsedCooldownMin = Number(elapsedMin);
    this.lastEvaluation = res;
    this.render();
    return { ok: true, evaluation: res, stateVersion: this.version };
  }

  stageOrder(contextId, lots, funds = this.availableFunds, elapsedMin = this.elapsedCooldownMin) {
    const ctx = this._findContext(contextId);
    if (!ctx) return { ok: false, reason: "UNKNOWN_CONTEXT", field: "context" };
    if (!Number.isInteger(lots) || lots < 1 || lots > 100) {
      return { ok: false, reason: "INVALID_LOTS", field: "lots" };
    }
    const evalRes = this._evalInternal(contextId, Number(funds), Number(elapsedMin));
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
    this.render();
    return { ok: true, version: this.version, stagedOrders: this.stagedOrders.map((o) => ({ ...o })) };
  }

  clearStaged() {
    this.stagedOrders = [];
    this.version += 1;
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

  commitOrders(expectedVersion, traderNote = "") {
    const check = this.checkCommit(expectedVersion);
    if (!check.ok) return check;
    const batchId = `PAPER-${Date.now().toString(36).toUpperCase()}`;
    const committed = this.stagedOrders.map((o) => ({ ...o, batchId, traderNote: String(traderNote || "").slice(0, 120) }));
    this.availableFunds = Number((this.availableFunds - check.totalCommitment).toFixed(2));
    this.committedOrders.push(...committed);
    this.stagedOrders = [];
    this.version += 1;
    this.render();
    return {
      ok: true,
      batchId,
      committedCount: committed.length,
      committedAmount: check.totalCommitment,
      remainingFunds: this.availableFunds,
      version: this.version,
    };
  }

  render() {
    if (typeof document === "undefined") return;
    const fundsEl = document.getElementById("fundsVal");
    const verEl = document.getElementById("verVal");
    const tbl = document.getElementById("priorsBody");
    const blotter = document.getElementById("blotterBody");
    const evalBox = document.getElementById("evalBox");
    if (fundsEl) fundsEl.textContent = `₹${this.availableFunds.toFixed(2)}`;
    if (verEl) verEl.textContent = `v${this.version}`;
    if (tbl) {
      tbl.innerHTML = CONTEXT_PRIORS.map((c) => {
        const badge = c.activated
          ? `<span class="badge ok">OOS ACTIVATED</span>`
          : `<span class="badge warn">BLOCKED</span>`;
        return `<tr>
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
    if (evalBox && this.lastEvaluation) {
      const e = this.lastEvaluation;
      evalBox.textContent = `context=${e.context}  approved=${e.approved}  lots=${e.lots}  qty=${e.quantity}  commitment=₹${e.commitment}  reason=${e.reason}`;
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
    document.getElementById("btnCommit")?.addEventListener("click", () => {
      const res = App.page.commitOrders(App.page.version, "Manual desk execution");
      if (!res.ok) alert(`Refused: ${res.reason}`);
    });
    App.page.render();
  });
}
