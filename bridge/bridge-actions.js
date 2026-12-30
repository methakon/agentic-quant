// Cross-origin stateless read-only action bridge for Agentic Quant Desk.
// Runs in a hidden frame on this site's origin with NO page DOM.
// Shares ONLY public read-only analytical capabilities (`callerOrigins: ["*"]`);
// irreversible paper commits remain strictly local to the interactive page.

import { CONTEXT_PRIORS, evaluateContext, publicContexts } from "../quant-core.js";

class BridgeActions {
  static EVERY_SITE = ["*"];

  static registerActions(actions) {
    actions.register(BridgeActions.readStateAction());
    actions.register(BridgeActions.evaluatePolicyAction());
  }

  static readStateAction() {
    return {
      name: "get_site_state",
      description:
        "Read public walk-forward OOS option priors, activation flags, and paper-sandbox policy metadata for Agentic Quant Desk. Read-only; exposes no visitor blotter or credentials.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: () => ({
        mode: "PAPER_SANDBOX_ONLY",
        bridge: "stateless-public-readonly",
        contexts: publicContexts(),
        unsupportedFeatures: [
          "Live real-money NSE/BSE order routing",
          "Cross-origin order commits (local interactive confirmation required)",
        ],
      }),
    };
  }

  static evaluatePolicyAction() {
    return {
      name: "evaluate_policy",
      description:
        "Deterministically evaluate walk-forward OOS status, fee-aware Kelly log-growth sizing, and 30-minute cooldown gating for a public option context.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["context"],
        properties: {
          context: {
            type: "string",
            enum: CONTEXT_PRIORS.map((c) => c.id),
            description: "Option context id from get_site_state.",
          },
          funds: {
            type: "number",
            minimum: 1,
            description: "Hypothetical paper wallet in INR (default 100000).",
          },
          elapsedMin: {
            type: "number",
            minimum: 0,
            description: "Minutes elapsed since last nonpositive outcome (30m cooldown).",
          },
        },
      },
      execute: (args) => evaluateContext(args.context, args.funds ?? 100000.0, args.elapsedMin ?? 35),
    };
  }
}

export const registerActions = BridgeActions.registerActions;
