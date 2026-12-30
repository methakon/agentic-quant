import { App } from "./script.js";

class SiteActions {
  static registerActions(actions) {
    actions.register(SiteActions.readStateAction());
    actions.register(SiteActions.evaluatePolicyAction());
    actions.register(SiteActions.stageOrderAction());
    actions.register(SiteActions.clearStagedAction());
    actions.register(SiteActions.commitOrderAction());
  }

  static readStateAction() {
    return {
      name: "get_site_state",
      description: "Read available paper funds, blotter version, pre-trained OOS metrics for all 6 option contexts, last policy evaluation, staged orders, committed orders, and unsupported features.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.getState(),
    };
  }

  static evaluatePolicyAction() {
    return {
      name: "evaluate_policy",
      description: "Run the walk-forward OOS and Kelly log-growth policy check for a chosen option context and cooldown elapsed minutes without staging an order.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["context"],
        properties: {
          context: { type: "string", enum: App.page.catalogIds(), description: "Option context id from website_get_site_state." },
          funds: { type: "number", minimum: 1, description: "Optional available paper funds in INR." },
          elapsedMin: { type: "number", minimum: 0, description: "Minutes elapsed since last nonpositive outcome (30m cooldown)." },
        },
      },
      execute: (args) => App.page.evaluatePolicy(args.context, args.funds, args.elapsedMin),
    };
  }

  static stageOrderAction() {
    return {
      name: "stage_paper_order",
      description: "Stage a reversible paper option order into the visible blotter after validating policy limits. Returns updated version or ok:false with reason.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["context", "lots"],
        properties: {
          context: { type: "string", enum: App.page.catalogIds(), description: "Option context id from website_get_site_state." },
          lots: { type: "integer", minimum: 1, maximum: 100, description: "Number of lots (25 units/lot)." },
          elapsedMin: { type: "number", minimum: 0, description: "Optional cooldown elapsed in minutes." },
        },
      },
      execute: (args) => App.page.stageOrder(args.context, args.lots, App.page.availableFunds, args.elapsedMin ?? App.page.elapsedCooldownMin),
    };
  }

  static clearStagedAction() {
    return {
      name: "clear_staged_orders",
      description: "Clear all staged (uncommitted) paper orders from the blotter.",
      effect: "write",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.clearStaged(),
    };
  }

  static commitOrderAction() {
    return {
      name: "commit_paper_order",
      description: "Commit the staged paper orders in the blotter and deduct their commitment from available paper funds. First call website_get_site_state in the same turn to obtain the current version.",
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["expectedVersion"],
        properties: {
          expectedVersion: { type: "integer", minimum: 1, description: "Current blotter version from website_get_site_state." },
          traderNote: { type: "string", description: "Optional short rationale note." },
        },
      },
      execute: (args) => App.page.commitOrders(args.expectedVersion, args.traderNote || ""),
    };
  }
}

export function registerActions(actions) {
  SiteActions.registerActions(actions);
}
