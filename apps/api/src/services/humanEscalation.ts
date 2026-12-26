import { randomInt } from "node:crypto";
import type {
  PrismaClient,
  SupportCategory,
  SupportPriority,
  SupportStatus,
} from "../../../../generated/prisma/client.js";

export interface EscalateInput {
  userId: string;
  orderId?: string;
  category: SupportCategory;
  reason: string;
  aiSummary: string;
}

export interface EscalateReceipt {
  ticket_id: string;
  order_id: string | null;
  category: SupportCategory;
  priority: SupportPriority;
  status: SupportStatus;
  expected_response_time: string;
  next_step: string;
  message: string;
}

function determinePriority(category: SupportCategory, reason: string): SupportPriority {
  const lower = reason.toLowerCase();
  if (
    category === "QUALITY_ISSUE" ||
    category === "MISSING_ITEM" ||
    category === "UNCLEAR_DISPUTE" ||
    lower.includes("allergen") ||
    lower.includes("allergy") ||
    lower.includes("safety") ||
    lower.includes("payment") ||
    lower.includes("double charge")
  ) {
    return "HIGH";
  }

  if (category === "PREPARING_REFUND_REQUEST" || category === "DELAY") {
    return "MEDIUM";
  }

  return "LOW";
}

/**
 * Human-in-the-Loop (HITL) Escalation Service:
 * Validates order ownership (if orderId is given), routes priority,
 * persists a SupportTicket (SUP-xxxxxx), and returns a warm receipt.
 */
export async function escalateToHumanSupport(
  prisma: PrismaClient,
  input: EscalateInput
): Promise<EscalateReceipt> {
  if (input.orderId) {
    const order = await prisma.order.findUnique({
      where: { id: input.orderId },
      select: { id: true, userId: true },
    });
    if (!order || order.userId !== input.userId) {
      throw new Error("ORDER_NOT_FOUND:Order not found for your account.");
    }
  }

  const priority = determinePriority(input.category, input.reason);
  const status: SupportStatus =
    input.category === "PREPARING_REFUND_REQUEST" ? "PENDING_HOTEL" : "OPEN";
  const ticketId = `SUP-${randomInt(100000, 999999)}`;

  const ticket = await prisma.$transaction(async (tx) => {
    const created = await tx.supportTicket.create({
      data: {
        id: ticketId,
        userId: input.userId,
        orderId: input.orderId ?? null,
        category: input.category,
        priority,
        reason: input.reason.trim(),
        aiSummary: input.aiSummary.trim(),
        status,
      },
    });

    if (input.orderId) {
      await tx.order.update({
        where: { id: input.orderId },
        data: {
          refundStatus:
            input.category === "PREPARING_REFUND_REQUEST"
              ? "PENDING_HOTEL_APPROVAL"
              : "ESCALATED_TO_HUMAN",
        },
      });
    }

    return created;
  });

  const nextStep =
    input.category === "PREPARING_REFUND_REQUEST"
      ? "Our team is contacting the restaurant partner to check if your dishes can be reassigned for a discretionary refund."
      : "A Twiggy Genie support specialist has received your order context and will reach out directly.";

  return {
    ticket_id: ticket.id,
    order_id: ticket.orderId,
    category: ticket.category,
    priority: ticket.priority,
    status: ticket.status,
    expected_response_time: "Within 10 minutes",
    next_step: nextStep,
    message: `We've created support ticket ${ticket.id} (${ticket.priority} priority). A human specialist will follow up within 10 minutes.`,
  };
}
