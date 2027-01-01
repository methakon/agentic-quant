import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

import {
  CONTEXT_PRIORS,
  GENESIS_HASH,
  allocatePolicy,
  computeKellyCurve,
  computeReceiptHash,
  evaluateContext,
  evaluateCustomSeries,
  generateAuditSigningKeyPair,
  parseCustomReturns,
  signAuditTip,
  verifyAuditChain,
  verifyAuditSignature,
} from "../quant-core.js";
import { registerActions } from "../bridge/bridge-actions.js";

const execFileAsync = promisify(execFile);

test("OOS-activated NIFTY CE returns positive Kelly optimum within funds", () => {
  const res = evaluateContext("NIFTY~CE~UP~DTE1", 100000, 35);
  assert.equal(res.ok, true);
  assert.equal(res.approved, true);
  assert.equal(res.exploratory, false);
  assert.ok(res.lots >= 1 && res.lots <= res.maxLots);
  assert.ok(res.commitment < 100000);
  assert.ok(res.expectedLogGrowth > 0);
});

test("Unactivated NIFTY FLAT enforces 30-minute cooldown gate", () => {
  const blocked = evaluateContext("NIFTY~CE~FLAT~DTE1", 100000, 10);
  assert.equal(blocked.approved, false);
  assert.equal(blocked.reason, "NONPOSITIVE_PROVISIONAL_EVIDENCE");

  const reexplore = evaluateContext("NIFTY~CE~FLAT~DTE1", 100000, 35);
  assert.equal(reexplore.approved, true);
  assert.equal(reexplore.exploratory, true);
  assert.equal(reexplore.lots, 1);
});

test("Insufficient funds rejects cleanly", () => {
  const res = allocatePolicy(1000, 100, 25, [0.1, 0.2], true, 35);
  assert.equal(res.approved, false);
  assert.equal(res.reason, "INSUFFICIENT_FUNDS");
});

test("Kelly curve stays bounded and monotonic-safe", () => {
  const ctx = CONTEXT_PRIORS[0];
  const curve = computeKellyCurve(100000, ctx.premium, ctx.lotSize, ctx.returns, 12);
  assert.ok(curve.length >= 5);
  assert.equal(curve[0].lots, 1);
  assert.ok(curve.every((pt) => Number.isFinite(pt.logGrowth)));
});

test("SHA-256 audit receipt chain verifies intact and detects 1-byte tampering", async () => {
  const r1Base = {
    prevHash: GENESIS_HASH,
    batchId: "PAPER-TEST1",
    committedAmount: 2543.5,
    remainingFunds: 97456.5,
    version: 3,
    orders: [{ context: "NIFTY~CE~UP~DTE1", lots: 1, quantity: 25, commitment: 2543.5 }],
    traderNote: "unit test",
  };
  const r1 = { ...r1Base, hash: await computeReceiptHash(GENESIS_HASH, r1Base) };
  const ok = await verifyAuditChain([r1]);
  assert.equal(ok.valid, true);
  assert.equal(ok.count, 1);

  const tampered = [{ ...r1, committedAmount: 2543.51 }];
  const bad = await verifyAuditChain(tampered);
  assert.equal(bad.valid, false);
  assert.equal(bad.reason, "DIGEST_TAMPER_DETECTED");
});

test("Cross-origin bridge exposes only read-only actions to * and executes cleanly without DOM", () => {
  const registered = [];
  registerActions({ register: (def) => registered.push(def) });
  assert.deepEqual(
    registered.map((a) => a.name),
    ["get_site_state", "evaluate_policy"]
  );
  for (const a of registered) {
    assert.equal(a.effect, "read");
    assert.equal(a.availability, "bridge");
    assert.deepEqual(a.callerOrigins, ["*"]);
  }
  const state = registered[0].execute();
  assert.equal(state.contexts.length, 6);
  const evalOut = registered[1].execute({ context: "NIFTY~CE~UP~DTE1" });
  assert.equal(evalOut.ok, true);
  assert.equal(evalOut.approved, true);
});

test("Offline CLI verifier passes intact ledger and rejects tampered ledger", async () => {
  const dir = await mkdtemp(join(tmpdir(), "aq-verify-"));
  try {
    const base = {
      prevHash: GENESIS_HASH,
      batchId: "PAPER-CLI1",
      committedAmount: 2543.5,
      remainingFunds: 97456.5,
      version: 2,
      orders: [{ context: "NIFTY~CE~UP~DTE1", lots: 1, quantity: 25, commitment: 2543.5 }],
      traderNote: "cli test",
    };
    const r1 = { ...base, hash: await computeReceiptHash(GENESIS_HASH, base) };
    const goodPath = join(dir, "good.json");
    const badPath = join(dir, "bad.json");
    const verifier = new URL("../kit/verify-receipt.mjs", import.meta.url).pathname;

    await writeFile(goodPath, JSON.stringify({ schema: "agentic-quant-audit-ledger/v1", tipHash: r1.hash, receipts: [r1] }));
    const { stdout } = await execFileAsync(process.execPath, [verifier, goodPath]);
    assert.match(stdout, /PASS: 1 receipt/);

    await writeFile(badPath, JSON.stringify({ schema: "agentic-quant-audit-ledger/v1", tipHash: r1.hash, receipts: [{ ...r1, committedAmount: 2543.51 }] }));
    await assert.rejects(
      () => execFileAsync(process.execPath, [verifier, badPath]),
      (err) => err.code === 1 && /DIGEST_TAMPER_DETECTED/.test(err.stderr)
    );

    const kp = await generateAuditSigningKeyPair();
    const exportedAt = "2027-01-01T08:00:00.000Z";
    const sig = await signAuditTip(kp.privateKey, r1.hash, 1, exportedAt);
    assert.equal(await verifyAuditSignature(kp.publicKeyJwk, sig, r1.hash, 1, exportedAt), true);

    const signedGood = join(dir, "signed-good.json");
    const signedBad = join(dir, "signed-bad.json");
    await writeFile(
      signedGood,
      JSON.stringify({
        schema: "agentic-quant-audit-ledger/v2",
        exportedAt,
        tipHash: r1.hash,
        signatureAlgorithm: "ECDSA-P256-SHA256",
        publicKeyJwk: kp.publicKeyJwk,
        signature: sig,
        receipts: [r1],
      })
    );
    const signedOut = await execFileAsync(process.execPath, [verifier, signedGood]);
    assert.match(signedOut.stdout, /ECDSA P-256 signature VALID/);

    await writeFile(
      signedBad,
      JSON.stringify({
        schema: "agentic-quant-audit-ledger/v2",
        exportedAt: "2027-01-01T09:00:00.000Z",
        tipHash: r1.hash,
        signatureAlgorithm: "ECDSA-P256-SHA256",
        publicKeyJwk: kp.publicKeyJwk,
        signature: sig,
        receipts: [r1],
      })
    );
    await assert.rejects(
      () => execFileAsync(process.execPath, [verifier, signedBad]),
      (err) => err.code === 1 && /SIGNATURE_INVALID/.test(err.stderr)
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("Fractional Kelly and stress-test sliders reduce sizing monotonically", () => {
  const full = evaluateContext("NIFTY~CE~UP~DTE1", 100000, 35, { kellyMultiplier: 1.0 });
  const half = evaluateContext("NIFTY~CE~UP~DTE1", 100000, 35, { kellyMultiplier: 0.5 });
  const quarter = evaluateContext("NIFTY~CE~UP~DTE1", 100000, 35, { kellyMultiplier: 0.25 });
  assert.ok(half.lots <= full.lots && quarter.lots <= half.lots);
  assert.equal(half.fullKellyLots, full.lots);

  const stressed = evaluateContext("NIFTY~CE~UP~DTE1", 100000, 35, { returnHaircutPct: -20, extraFeeBps: 50 });
  assert.equal(stressed.approved, false);
  assert.equal(stressed.reason, "NONPOSITIVE_EMPIRICAL_LOG_GROWTH");
});

test("Custom local return series parser handles CSV, %, and JSON arrays safely", () => {
  const csv = parseCustomReturns("12%, -5%, 18%, 9%");
  assert.equal(csv.ok, true);
  assert.deepEqual(csv.returns, [0.12, -0.05, 0.18, 0.09]);

  const json = parseCustomReturns("[0.15, -0.04, 0.11, 0.14]");
  assert.equal(json.ok, true);
  const ev = evaluateCustomSeries(json.returns, 100000, 35, { kellyMultiplier: 0.5 });
  assert.equal(ev.approved, true);
  assert.equal(ev.context, "CUSTOM~LOCAL~CSV");

  assert.equal(parseCustomReturns("0.1").ok, false);
  assert.equal(parseCustomReturns("-1.5, 0.2").ok, false);
});
