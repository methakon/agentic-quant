#!/usr/bin/env node
/**
 * Offline verifier for exported Agentic Quant Desk SHA-256 + ECDSA P-256 audit ledgers.
 *
 * Usage:
 *   node kit/verify-receipt.mjs <path-to-agentic-quant-audit-ledger.json>
 */
import { readFile } from "node:fs/promises";
import { verifyAuditChain, verifyAuditSignature, GENESIS_HASH } from "../quant-core.js";

const filePath = process.argv[2];
if (!filePath) {
  console.error("Usage: node kit/verify-receipt.mjs <ledger.json>");
  process.exit(2);
}

try {
  const raw = JSON.parse(await readFile(filePath, "utf8"));
  const receipts = Array.isArray(raw) ? raw : raw?.receipts;
  if (!Array.isArray(receipts)) {
    console.error("FAIL: JSON must be an array of receipts or an object with a `receipts` array.");
    process.exit(1);
  }

  let tipHash = GENESIS_HASH;
  if (receipts.length > 0) {
    const result = await verifyAuditChain(receipts);
    if (!result.valid) {
      console.error(`FAIL: Broken audit chain at receipt #${result.brokenAt + 1} (${result.reason}).`);
      process.exit(1);
    }
    tipHash = result.tipHash;
  }

  if (raw?.tipHash && raw.tipHash !== tipHash) {
    console.error(`FAIL: Declared tipHash (${raw.tipHash}) does not match computed tipHash (${tipHash}).`);
    process.exit(1);
  }

  let sigMsg = "unsigned (legacy v1 ledger)";
  if (raw?.signature && raw?.publicKeyJwk) {
    const validSig = await verifyAuditSignature(
      raw.publicKeyJwk,
      raw.signature,
      tipHash,
      receipts.length,
      raw.exportedAt || ""
    );
    if (!validSig) {
      console.error("FAIL: ECDSA P-256 signature verification failed (SIGNATURE_INVALID).");
      process.exit(1);
    }
    sigMsg = "ECDSA P-256 signature VALID";
  }

  console.log(`PASS: ${receipts.length} receipt(s) verified via SHA-256 (${sigMsg}).`);
  console.log(`Tip hash: ${tipHash}`);
} catch (err) {
  console.error(`FAIL: ${err?.message || err}`);
  process.exit(1);
}
