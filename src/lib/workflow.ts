import type { ActorContext, OrderStatus } from "./types";

export const ALLOWED_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  New: ["Assigned"],
  Assigned: ["In Progress"],
  "In Progress": ["Job Done"],
  "Job Done": ["Reviewed"],
  Reviewed: ["Closed"],
  Closed: [],
};

export interface TransitionCheckResult {
  allowed: boolean;
  reason?: string;
}

export function isValidStatusTransition(
  fromStatus: OrderStatus,
  toStatus: OrderStatus
): boolean {
  return ALLOWED_TRANSITIONS[fromStatus].includes(toStatus);
}

/**
 * Enforces both the state machine (New -> Assigned -> In Progress -> Job Done -> Reviewed -> Closed)
 * and role/ownership permissions.
 */
export function validateStatusTransition(params: {
  fromStatus: OrderStatus;
  toStatus: OrderStatus;
  actor: ActorContext;
  assignedTechnicianId: string | null;
}): TransitionCheckResult {
  const { fromStatus, toStatus, actor, assignedTechnicianId } = params;

  if (!isValidStatusTransition(fromStatus, toStatus)) {
    const allowedNext = ALLOWED_TRANSITIONS[fromStatus];
    const nextHint =
      allowedNext.length > 0
        ? `Allowed next state: ${allowedNext.join(", ")}.`
        : "Order is already in terminal state Closed.";
    return {
      allowed: false,
      reason: `Invalid transition from "${fromStatus}" to "${toStatus}". ${nextHint}`,
    };
  }

  // Role & ownership guards per transition
  if (fromStatus === "New" && toStatus === "Assigned") {
    if (actor.role !== "Admin") {
      return {
        allowed: false,
        reason: "Only Admin can assign a technician to a new order.",
      };
    }
    return { allowed: true };
  }

  if (
    (fromStatus === "Assigned" && toStatus === "In Progress") ||
    (fromStatus === "In Progress" && toStatus === "Job Done")
  ) {
    if (actor.role !== "Technician") {
      return {
        allowed: false,
        reason: `Only the assigned Technician can move an order to "${toStatus}".`,
      };
    }
    if (!assignedTechnicianId || actor.technicianId !== assignedTechnicianId) {
      return {
        allowed: false,
        reason:
          "Only the technician assigned to this order can update its field progress or complete it.",
      };
    }
    return { allowed: true };
  }

  if (
    (fromStatus === "Job Done" && toStatus === "Reviewed") ||
    (fromStatus === "Reviewed" && toStatus === "Closed")
  ) {
    if (actor.role !== "Manager") {
      return {
        allowed: false,
        reason: `Only Manager can transition an order to "${toStatus}".`,
      };
    }
    return { allowed: true };
  }

  return { allowed: false, reason: "Transition not permitted." };
}
