/**
 * Pure, DOM-free quantitative options risk, sizing, stress-test & crypto core shared by:
 *   - browser page (`script.js`)
 *   - cross-origin read-only action bridge (`bridge/bridge-actions.js`)
 *   - offline audit ledger verifier CLI (`kit/verify-receipt.mjs`)
 *   - Node unit tests (`tests/quant-core.test.mjs`)
 */

export const FEE_FIXED_INR = 40.0;
export const FEE_RATE = 0.0007; // 7 bps per side (0.14% round-trip)
export const COOLDOWN_MINUTES = 30;
export const GENESIS_HASH = "0".repeat(64);
export const PARTNER_AGENT_CUSTOMS_URL = "https://montbaga.github.io/agent-customs/";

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

export function effectiveFeeRate(extraFeeBps = 0) {
  const bps = Number.isFinite(extraFeeBps) ? Math.max(0, extraFeeBps) : 0;
  return FEE_RATE + bps / 10000;
}

export function applyReturnHaircut(returns, haircutPct = 0) {
  const shift = (Number.isFinite(haircutPct) ? haircutPct : 0) / 100;
  return returns.map((r) => Math.max(-0.99, r + shift));
}

export function computeLogGrowthAtLots(wallet, price, lotSize, returns, lots, extraFeeBps = 0) {
  const feeRate = effectiveFeeRate(extraFeeBps);
  const unit = price * (1 + 2 * feeRate);
  if (lots < 1 || FEE_FIXED_INR + lots * lotSize * unit >= wallet) return -Infinity;
  const q = lots * lotSize;
  const nets = returns.map((r) => r * price - price * feeRate - price * (1 + r) * feeRate);
  let mean = 0;
  for (const s of nets) {
    const w = wallet + q * s - FEE_FIXED_INR;
    if (w <= 0) return -Infinity;
    mean += Math.log(w / wallet) / nets.length;
  }
  return mean;
}

export function computeKellyCurve(wallet, price, lotSize, returns, steps = 20, opts = {}) {
  const extraFeeBps = opts.extraFeeBps ?? 0;
  const haircutPct = opts.returnHaircutPct ?? 0;
  const adjReturns = haircutPct ? applyReturnHaircut(returns, haircutPct) : returns;
  const feeRate = effectiveFeeRate(extraFeeBps);
  const unit = price * (1 + 2 * feeRate);
  let maxLots = Math.floor((wallet - FEE_FIXED_INR) / unit / lotSize);
  if (maxLots > 0 && FEE_FIXED_INR + maxLots * lotSize * unit >= wallet) maxLots -= 1;
  if (maxLots < 1) return [];
  const points = [];
  const stride = Math.max(1, Math.floor(maxLots / steps));
  for (let lots = 1; lots <= maxLots; lots += stride) {
    const g = computeLogGrowthAtLots(wallet, price, lotSize, adjReturns, lots, extraFeeBps);
    if (Number.isFinite(g)) points.push({ lots, logGrowth: Number(g.toFixed(6)) });
  }
  if (points.length && points[points.length - 1].lots !== maxLots) {
    const g = computeLogGrowthAtLots(wallet, price, lotSize, adjReturns, maxLots, extraFeeBps);
    if (Number.isFinite(g)) points.push({ lots: maxLots, logGrowth: Number(g.toFixed(6)) });
  }
  return points;
}

export function allocatePolicy(wallet, price, lotSize, returns, modelValidated, elapsedMin, opts = {}) {
  const kellyMultiplier =
    Number.isFinite(opts.kellyMultiplier) && opts.kellyMultiplier > 0 && opts.kellyMultiplier <= 1
      ? opts.kellyMultiplier
      : 1.0;
  const extraFeeBps = opts.extraFeeBps ?? 0;
  const haircutPct = opts.returnHaircutPct ?? 0;
  const adjReturns = haircutPct ? applyReturnHaircut(returns, haircutPct) : returns;
  const feeRate = effectiveFeeRate(extraFeeBps);
  const unit = price * (1 + 2 * feeRate);
  let maxLots = Math.floor((wallet - FEE_FIXED_INR) / unit / lotSize);
  if (maxLots > 0 && FEE_FIXED_INR + maxLots * lotSize * unit >= wallet) maxLots -= 1;
  if (maxLots < 1) {
    return {
      approved: false,
      exploratory: false,
      lots: 0,
      fullKellyLots: 0,
      kellyMultiplier,
      maxLots: 0,
      quantity: 0,
      commitment: 0,
      feeDrag: 0,
      expectedLogGrowth: 0,
      effectiveFeeBps: Number((feeRate * 10000).toFixed(1)),
      returnHaircutPct: haircutPct,
      reason: "INSUFFICIENT_FUNDS",
    };
  }
  const score = (lots) => computeLogGrowthAtLots(wallet, price, lotSize, adjReturns, lots, extraFeeBps);
  const exploratory = !modelValidated || adjReturns.length < 2;
  if (exploratory && adjReturns.length >= 2 && !(score(1) > 0)) {
    if (elapsedMin >= COOLDOWN_MINUTES) {
      const commitment = Number((FEE_FIXED_INR + lotSize * unit).toFixed(2));
      const feeDrag = Number((FEE_FIXED_INR + lotSize * price * 2 * feeRate).toFixed(2));
      return {
        approved: true,
        exploratory: true,
        lots: 1,
        fullKellyLots: 1,
        kellyMultiplier,
        maxLots,
        quantity: lotSize,
        commitment,
        feeDrag,
        expectedLogGrowth: Number(score(1).toFixed(6)),
        effectiveFeeBps: Number((feeRate * 10000).toFixed(1)),
        returnHaircutPct: haircutPct,
        reason: "EXPLORATORY_PAPER: cooldown re-exploration after prior nonpositive evidence",
      };
    }
    return {
      approved: false,
      exploratory: true,
      lots: 0,
      fullKellyLots: 0,
      kellyMultiplier,
      maxLots,
      quantity: 0,
      commitment: 0,
      feeDrag: 0,
      expectedLogGrowth: Number(score(1).toFixed(6)),
      effectiveFeeBps: Number((feeRate * 10000).toFixed(1)),
      returnHaircutPct: haircutPct,
      reason: "NONPOSITIVE_PROVISIONAL_EVIDENCE",
    };
  }
  let fullKellyLots = 1;
  let lots = 1;
  if (!exploratory) {
    let lo = 1;
    let hi = maxLots;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (score(mid + 1) > score(mid)) lo = mid + 1;
      else hi = mid;
    }
    fullKellyLots = lo;
    if (!(score(fullKellyLots) > 0)) {
      return {
        approved: false,
        exploratory: false,
        lots: 0,
        fullKellyLots: 0,
        kellyMultiplier,
        maxLots,
        quantity: 0,
        commitment: 0,
        feeDrag: 0,
        expectedLogGrowth: Number(score(1).toFixed(6)),
        effectiveFeeBps: Number((feeRate * 10000).toFixed(1)),
        returnHaircutPct: haircutPct,
        reason: "NONPOSITIVE_EMPIRICAL_LOG_GROWTH",
      };
    }
    lots = Math.max(1, Math.min(maxLots, Math.floor(fullKellyLots * kellyMultiplier)));
  }
  const qty = lots * lotSize;
  const commitment = Number((FEE_FIXED_INR + qty * unit).toFixed(2));
  const feeDrag = Number((FEE_FIXED_INR + qty * price * 2 * feeRate).toFixed(2));
  return {
    approved: true,
    exploratory,
    lots,
    fullKellyLots,
    kellyMultiplier,
    maxLots,
    quantity: qty,
    commitment,
    feeDrag,
    expectedLogGrowth: Number(score(lots).toFixed(6)),
    effectiveFeeBps: Number((feeRate * 10000).toFixed(1)),
    returnHaircutPct: haircutPct,
    reason: exploratory
      ? "EXPLORATORY_PAPER: provisional 1-lot"
      : kellyMultiplier < 1
        ? `EMPIRICAL_LOG_GROWTH: ${(kellyMultiplier * 100).toFixed(0)}% Fractional Kelly (${lots}L of ${fullKellyLots}L full optimum)`
        : "EMPIRICAL_LOG_GROWTH: OOS-validated Kelly log-wealth optimum",
  };
}

export function evaluateContext(contextId, funds = 100000.0, elapsedMin = 35, opts = {}) {
  const ctx = findContext(contextId);
  if (!ctx) return { ok: false, reason: "UNKNOWN_CONTEXT", field: "context" };
  if (!Number.isFinite(funds) || funds <= 0) return { ok: false, reason: "INVALID_FUNDS", field: "funds" };
  if (!Number.isFinite(elapsedMin) || elapsedMin < 0) return { ok: false, reason: "INVALID_COOLDOWN", field: "elapsedMin" };
  const alloc = allocatePolicy(funds, ctx.premium, ctx.lotSize, ctx.returns, ctx.activated, elapsedMin, opts);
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

export function parseCustomReturns(rawText) {
  const trimmed = String(rawText || "").trim();
  if (!trimmed) return { ok: false, reason: "EMPTY_INPUT" };
  let nums = [];
  try {
    if (trimmed.startsWith("[")) {
      const parsed = JSON.parse(trimmed);
      if (!Array.isArray(parsed)) return { ok: false, reason: "JSON_MUST_BE_ARRAY" };
      nums = parsed.map(Number);
    } else {
      nums = trimmed
        .split(/[\s,;]+/)
        .filter(Boolean)
        .map((tok) => (tok.endsWith("%") ? Number(tok.slice(0, -1)) / 100 : Number(tok)));
    }
  } catch {
    return { ok: false, reason: "INVALID_NUMBER_OR_JSON_FORMAT" };
  }
  if (nums.length < 2) return { ok: false, reason: "NEED_AT_LEAST_2_RETURNS" };
  if (nums.some((n) => !Number.isFinite(n) || n <= -1 || n > 10)) {
    return { ok: false, reason: "RETURNS_MUST_BE_DECIMALS_BETWEEN_-0.99_AND_10" };
  }
  return { ok: true, returns: nums };
}

export function evaluateCustomSeries(returns, funds = 100000.0, elapsedMin = 35, opts = {}) {
  const premium = opts.premium ?? 100.0;
  const lotSize = opts.lotSize ?? 25;
  const alloc = allocatePolicy(funds, premium, lotSize, returns, true, elapsedMin, opts);
  return {
    ok: true,
    context: "CUSTOM~LOCAL~CSV",
    funds,
    elapsedMin,
    oosActivated: true,
    oosTrades: returns.length,
    oosGrowth: alloc.expectedLogGrowth,
    samples: returns.length,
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

function bytesToBase64(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function base64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function ledgerSignatureMessage(tipHash, count, exportedAt) {
  return `agentic-quant-audit-ledger/v2|tip=${tipHash}|count=${count}|at=${exportedAt}`;
}

export async function generateAuditSigningKeyPair() {
  const kp = await globalThis.crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"]
  );
  const publicKeyJwk = await globalThis.crypto.subtle.exportKey("jwk", kp.publicKey);
  return { privateKey: kp.privateKey, publicKey: kp.publicKey, publicKeyJwk };
}

export async function signAuditTip(privateKey, tipHash, count, exportedAt) {
  const data = new TextEncoder().encode(ledgerSignatureMessage(tipHash, count, exportedAt));
  const sigBuf = await globalThis.crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    privateKey,
    data
  );
  return bytesToBase64(new Uint8Array(sigBuf));
}

export async function verifyAuditSignature(publicKeyJwk, signatureB64, tipHash, count, exportedAt) {
  const pub = await globalThis.crypto.subtle.importKey(
    "jwk",
    publicKeyJwk,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["verify"]
  );
  const data = new TextEncoder().encode(ledgerSignatureMessage(tipHash, count, exportedAt));
  const sigBytes = base64ToBytes(signatureB64);
  return globalThis.crypto.subtle.verify(
    { name: "ECDSA", hash: "SHA-256" },
    pub,
    sigBytes,
    data
  );
}
