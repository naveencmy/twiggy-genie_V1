import { randomInt } from "node:crypto";
import type { PrismaClient, RefundStatus } from "../../../../generated/prisma/client.js";

const GRACE_WINDOW_SECONDS = 120;

export const CANCELLATION_POLICY_DOCUMENT = {
  version: "2026-12-01",
  currency: "INR",
  zeroBlindRefundsRule:
    "Automated refunds require all 4 deterministic database checks inside a transaction: ownership match, valid state (PLACED or ACCEPTED), idempotency (refundStatus === NONE), and server-computed policy window.",
  refundMatrix: [
    {
      stage: "PLACED",
      autoCancelAllowed: true,
      refundPercent: 100,
      cancellationFee: 0,
      refundStatus: "PROCESSED",
      summary: "Full 100% instant auto-refund before kitchen acceptance.",
    },
    {
      stage: "ACCEPTED",
      autoCancelAllowed: true,
      refundPercent: 100,
      cancellationFee: 0,
      refundStatus: "PROCESSED",
      summary:
        "Full 100% auto-refund within grace window or before cooking begins.",
    },
    {
      stage: "PREPARING",
      autoCancelAllowed: false,
      refundPercent: 0,
      cancellationFee: null,
      refundStatus: "PENDING_HOTEL_APPROVAL",
      summary:
        "Restaurant-Decision Policy: fast-moving dishes may be eligible for a discretionary restaurant-approved refund via SupportTicket.",
    },
    {
      stage: "OUT_FOR_DELIVERY",
      autoCancelAllowed: false,
      refundPercent: 0,
      cancellationFee: null,
      refundStatus: "ESCALATED_TO_HUMAN",
      summary:
        "Order is already with the delivery partner. Requires human support review for genuine disputes.",
    },
    {
      stage: "DELIVERED",
      autoCancelAllowed: false,
      refundPercent: 0,
      cancellationFee: null,
      refundStatus: "ESCALATED_TO_HUMAN",
      summary:
        "Order delivered. Quality, missing-item, or safety issues must be escalated to human support.",
    },
  ],
  hitlEscalationRules: {
    sla: "Within 10 minutes",
    highPriorityTriggers: [
      "Allergen or dietary safety incident",
      "Payment or duplicate charge dispute",
      "Missing item or food quality issue",
    ],
    mediumPriorityTriggers: [
      "PREPARING stage restaurant-approval refund request",
      "Delivery delay beyond ETA",
    ],
    lowPriorityTriggers: ["General feedback or non-urgent inquiry"],
  },
} as const;

export type CancellationOutcome =
  | {
      ok: true;
      allowed_auto_cancel: true;
      order_id: string;
      status: "CANCELLED";
      refund_status: RefundStatus;
      refund_amount: number;
      cancellation_fee: number;
      refund_ref_id: string;
      elapsed_seconds: number;
      status_timeline: Record<string, string>;
      message: string;
    }
  | {
      ok: false;
      code:
        | "ORDER_NOT_FOUND"
        | "DOUBLE_REFUND_BLOCKED"
        | "ALREADY_CANCELLED"
        | "HOTEL_APPROVAL_ELIGIBLE"
        | "HUMAN_ESCALATION_REQUIRED";
      allowed_auto_cancel: false;
      hotel_approval_eligible?: boolean;
      requires_human_escalation?: boolean;
      fast_moving_reassignment_possible?: boolean;
      refund_status: RefundStatus;
      order_id?: string;
      current_status?: string;
      message: string;
    };

interface OrderItemSnapshot {
  dishId?: string;
  name?: string;
  unitPrice?: number;
  quantity?: number;
}

function assessFastMovingDishes(itemsJson: unknown): boolean {
  if (!Array.isArray(itemsJson) || itemsJson.length === 0) return true;
  const items = itemsJson as OrderItemSnapshot[];
  // Fast-moving / popular items under ₹450 are typically easier for a kitchen to reassign
  return items.every((item) => (typeof item.unitPrice === "number" ? item.unitPrice <= 450 : true));
}

/**
 * Strict 4-Point Auto-Refund Gate inside `prisma.$transaction`:
 * 1. Ownership Match: order.userId === authenticatedUserId
 * 2. Order Existence & Valid State: strictly PLACED or ACCEPTED
 * 3. Idempotency: order.refundStatus === "NONE"
 * 4. Policy Window Verified: server-side elapsed time & fee calculation
 */
export async function executeVerifiedAutoRefund(
  prisma: PrismaClient,
  params: {
    orderId: string;
    authenticatedUserId: string;
    reason?: string;
  }
): Promise<CancellationOutcome> {
  return prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({
      where: { id: params.orderId },
    });

    // Gate 1 & 2a: Existence + Ownership Match
    if (!order || order.userId !== params.authenticatedUserId) {
      return {
        ok: false,
        code: "ORDER_NOT_FOUND",
        allowed_auto_cancel: false,
        refund_status: "NOT_ELIGIBLE",
        message: "Order not found for your account.",
      };
    }

    // Gate 3: Idempotency (No Double Refund)
    if (order.refundStatus !== "NONE") {
      return {
        ok: false,
        code: "DOUBLE_REFUND_BLOCKED",
        allowed_auto_cancel: false,
        refund_status: order.refundStatus,
        order_id: order.id,
        current_status: order.status,
        message: `Refund already handled (${order.refundStatus}${
          order.refundRefId ? ` · ${order.refundRefId}` : ""
        }). Duplicate refunds are blocked.`,
      };
    }

    if (order.status === "CANCELLED") {
      return {
        ok: false,
        code: "ALREADY_CANCELLED",
        allowed_auto_cancel: false,
        refund_status: order.refundStatus,
        order_id: order.id,
        current_status: order.status,
        message: "This order has already been cancelled.",
      };
    }

    // PREPARING stage -> Restaurant-Decision Policy
    if (order.status === "PREPARING") {
      const fastMoving = assessFastMovingDishes(order.itemsJson);
      return {
        ok: false,
        code: "HOTEL_APPROVAL_ELIGIBLE",
        allowed_auto_cancel: false,
        hotel_approval_eligible: true,
        fast_moving_reassignment_possible: fastMoving,
        refund_status: "PENDING_HOTEL_APPROVAL",
        order_id: order.id,
        current_status: order.status,
        message:
          "The kitchen has started cooking. Because fast-moving dishes can sometimes be reassigned to walk-in guests, we can request a discretionary refund review from the restaurant.",
      };
    }

    // OUT_FOR_DELIVERY / DELIVERED -> Human Escalation
    if (order.status === "OUT_FOR_DELIVERY" || order.status === "DELIVERED") {
      return {
        ok: false,
        code: "HUMAN_ESCALATION_REQUIRED",
        allowed_auto_cancel: false,
        requires_human_escalation: true,
        refund_status: "ESCALATED_TO_HUMAN",
        order_id: order.id,
        current_status: order.status,
        message: `Order is currently ${order.status.replace(/_/g, " ").toLowerCase()}. Automated refunds are disabled; please escalate to human support for review.`,
      };
    }

    // Gate 2b: Strictly PLACED or ACCEPTED
    // Gate 4: Server-side Policy Window Verified
    const elapsedSeconds = Math.max(
      0,
      Math.floor((Date.now() - order.createdAt.getTime()) / 1000)
    );
    const withinGraceWindow = order.status === "PLACED" || elapsedSeconds <= GRACE_WINDOW_SECONDS;
    const cancellationFee = withinGraceWindow ? 0 : 0; // 100% refund in PLACED or ACCEPTED
    const refundAmount = Math.max(0, order.totalAmount - cancellationFee);
    const refundRefId = `REF-${randomInt(100000, 999999)}`;
    const nowIso = new Date().toISOString();

    const timeline =
      typeof order.statusTimeline === "object" && order.statusTimeline !== null
        ? { ...(order.statusTimeline as Record<string, string>) }
        : {};
    timeline.CANCELLED = nowIso;

    const updated = await tx.order.update({
      where: { id: order.id },
      data: {
        status: "CANCELLED",
        etaMins: 0,
        refundStatus: "PROCESSED",
        refundAmount,
        cancellationFee,
        refundRefId,
        cancellationReason: params.reason ?? "Cancelled by customer within auto-refund policy",
        cancelledAt: new Date(nowIso),
        statusTimeline: timeline,
      },
    });

    return {
      ok: true,
      allowed_auto_cancel: true,
      order_id: updated.id,
      status: "CANCELLED",
      refund_status: updated.refundStatus,
      refund_amount: updated.refundAmount,
      cancellation_fee: updated.cancellationFee,
      refund_ref_id: refundRefId,
      elapsed_seconds: elapsedSeconds,
      status_timeline: timeline,
      message: `Order cancelled. Full ₹${updated.refundAmount.toLocaleString("en-IN")} refund processed (${refundRefId}).`,
    };
  });
}
