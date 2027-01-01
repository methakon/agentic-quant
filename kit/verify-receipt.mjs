#!/usr/bin/env node
/**
 * Offline verifier for exported Agentic Quant Desk SHA-256 audit ledgers.
 *
 * Usage:
 *   node kit/verify-receipt.mjs <path-to-agentic-quant-audit-ledger.json>
 */
import { readFile } from "node:fs/promises";
import { verifyAuditChain, GENESIS_HASH } from "../quant-core.js";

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
  if (receipts.length === 0) {
    console.log(`PASS: Empty audit ledger (genesis intact: ${GENESIS_HASH.slice(0, 16)}…).`);
    process.exit(0);
  }
  const result = await verifyAuditChain(receipts);
  if (!result.valid) {
    console.error(`FAIL: Broken audit chain at receipt #${result.brokenAt + 1} (${result.reason}).`);
    process.exit(1);
  }
  if (raw?.tipHash && raw.tipHash !== result.tipHash) {
    console.error(`FAIL: Declared tipHash (${raw.tipHash}) does not match computed tipHash (${result.tipHash}).`);
    process.exit(1);
  }
  console.log(`PASS: ${result.count} receipt(s) verified via SHA-256.`);
  console.log(`Tip hash: ${result.tipHash}`);
} catch (err) {
  console.error(`FAIL: ${err?.message || err}`);
  process.exit(1);
}
