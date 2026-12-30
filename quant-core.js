/**
 * Pure, DOM-free quantitative options risk & sizing core shared by:
 *   - browser page (`script.js`)
 *   - cross-origin read-only action bridge (`bridge/bridge-actions.js`)
 *   - Node unit tests (`tests/quant-core.test.mjs`)
 */

export const FEE_FIXED_INR = 40.0;
export const FEE_RATE = 0.0007; // 7 bps per side (0.14% round-trip)
export const COOLDOWN_MINUTES = 30;
export const GENESIS_HASH = "0".repeat(64);

export const CONTEXT_PRIORS = [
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

export function findContext(id) {
  return CONTEXT_PRIORS.find((c) => c.id === id) || null;
}

export function publicContexts() {
  return CONTEXT_PRIORS.map((c) => ({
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
  }));
}

export function computeLogGrowthAtLots(wallet, price, lotSize, returns, lots) {
  const unit = price * (1 + 2 * FEE_RATE);
  if (lots < 1 || FEE_FIXED_INR + lots * lotSize * unit >= wallet) return -Infinity;
  const q = lots * lotSize;
  const nets = returns.map((r) => r * price - price * FEE_RATE - price * (1 + r) * FEE_RATE);
  let mean = 0;
  for (const s of nets) {
    const w = wallet + q * s - FEE_FIXED_INR;
    if (w <= 0) return -Infinity;
    mean += Math.log(w / wallet) / nets.length;
  }
  return mean;
}

export function computeKellyCurve(wallet, price, lotSize, returns, steps = 20) {
  const unit = price * (1 + 2 * FEE_RATE);
  let maxLots = Math.floor((wallet - FEE_FIXED_INR) / unit / lotSize);
  if (maxLots > 0 && FEE_FIXED_INR + maxLots * lotSize * unit >= wallet) maxLots -= 1;
  if (maxLots < 1) return [];
  const points = [];
  const stride = Math.max(1, Math.floor(maxLots / steps));
  for (let lots = 1; lots <= maxLots; lots += stride) {
    const g = computeLogGrowthAtLots(wallet, price, lotSize, returns, lots);
    if (Number.isFinite(g)) points.push({ lots, logGrowth: Number(g.toFixed(6)) });
  }
  if (points.length && points[points.length - 1].lots !== maxLots) {
    const g = computeLogGrowthAtLots(wallet, price, lotSize, returns, maxLots);
    if (Number.isFinite(g)) points.push({ lots: maxLots, logGrowth: Number(g.toFixed(6)) });
  }
  return points;
}

export function allocatePolicy(wallet, price, lotSize, returns, modelValidated, elapsedMin) {
  const unit = price * (1 + 2 * FEE_RATE);
  let maxLots = Math.floor((wallet - FEE_FIXED_INR) / unit / lotSize);
  if (maxLots > 0 && FEE_FIXED_INR + maxLots * lotSize * unit >= wallet) maxLots -= 1;
  if (maxLots < 1) {
    return { approved: false, exploratory: false, lots: 0, maxLots: 0, quantity: 0, commitment: 0, feeDrag: 0, expectedLogGrowth: 0, reason: "INSUFFICIENT_FUNDS" };
  }
  const score = (lots) => computeLogGrowthAtLots(wallet, price, lotSize, returns, lots);
  const exploratory = !modelValidated || returns.length < 2;
  if (exploratory && returns.length >= 2 && !(score(1) > 0)) {
    if (elapsedMin >= COOLDOWN_MINUTES) {
      const commitment = Number((FEE_FIXED_INR + lotSize * unit).toFixed(2));
      const feeDrag = Number((FEE_FIXED_INR + lotSize * price * 2 * FEE_RATE).toFixed(2));
      return {
        approved: true,
        exploratory: true,
        lots: 1,
        maxLots,
        quantity: lotSize,
        commitment,
        feeDrag,
        expectedLogGrowth: Number(score(1).toFixed(6)),
        reason: "EXPLORATORY_PAPER: cooldown re-exploration after prior nonpositive evidence",
      };
    }
    return {
      approved: false,
      exploratory: true,
      lots: 0,
      maxLots,
      quantity: 0,
      commitment: 0,
      feeDrag: 0,
      expectedLogGrowth: Number(score(1).toFixed(6)),
      reason: "NONPOSITIVE_PROVISIONAL_EVIDENCE",
    };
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
      return {
        approved: false,
        exploratory: false,
        lots: 0,
        maxLots,
        quantity: 0,
        commitment: 0,
        feeDrag: 0,
        expectedLogGrowth: Number(score(1).toFixed(6)),
        reason: "NONPOSITIVE_EMPIRICAL_LOG_GROWTH",
      };
    }
  }
  const qty = lots * lotSize;
  const commitment = Number((FEE_FIXED_INR + qty * unit).toFixed(2));
  const feeDrag = Number((FEE_FIXED_INR + qty * price * 2 * FEE_RATE).toFixed(2));
  return {
    approved: true,
    exploratory,
    lots,
    maxLots,
    quantity: qty,
    commitment,
    feeDrag,
    expectedLogGrowth: Number(score(lots).toFixed(6)),
    reason: exploratory
      ? "EXPLORATORY_PAPER: provisional 1-lot"
      : "EMPIRICAL_LOG_GROWTH: OOS-validated Kelly log-wealth optimum",
  };
}

export function evaluateContext(contextId, funds = 100000.0, elapsedMin = 35) {
  const ctx = findContext(contextId);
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
    samples: ctx.samples,
    cooldownRequiredMin: COOLDOWN_MINUTES,
    ...alloc,
  };
}

export async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(String(text));
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function computeReceiptHash(prevHash, record) {
  const canonical = JSON.stringify({
    prevHash,
    batchId: record.batchId,
    committedAmount: record.committedAmount,
    remainingFunds: record.remainingFunds,
    version: record.version,
    orders: (record.orders || []).map((o) => ({
      context: o.context,
      lots: o.lots,
      quantity: o.quantity,
      commitment: o.commitment,
    })),
    traderNote: record.traderNote || "",
  });
  return sha256Hex(canonical);
}

export async function verifyAuditChain(receipts) {
  let prev = GENESIS_HASH;
  for (let i = 0; i < receipts.length; i++) {
    const r = receipts[i];
    if (r.prevHash !== prev) {
      return { valid: false, brokenAt: i, reason: "PREV_HASH_MISMATCH" };
    }
    const expected = await computeReceiptHash(prev, r);
    if (r.hash !== expected) {
      return { valid: false, brokenAt: i, reason: "DIGEST_TAMPER_DETECTED" };
    }
    prev = r.hash;
  }
  return { valid: true, count: receipts.length, tipHash: prev };
}
