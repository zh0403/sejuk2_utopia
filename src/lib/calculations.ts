import { getMytCompactDate } from "./datetime";
import type { OrderStatus, SupervisorFlag } from "./types";

export const SUPERVISOR_EXTRA_CHARGE_MULTIPLIER = 1.25;
export const MAX_JOB_ATTACHMENTS = 6;
export const MAX_WORK_PROOF_ATTACHMENTS = 3;
export const MAX_RECEIPT_ATTACHMENTS = 3;

export function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Authoritative server-side calculation for final service amount.
 */
export function calculateFinalAmount(
  quotedPrice: number,
  extraCharges: number
): number {
  if (!Number.isFinite(quotedPrice) || quotedPrice < 0) {
    throw new Error("Quoted price must be a non-negative finite number.");
  }
  if (!Number.isFinite(extraCharges) || extraCharges < 0) {
    throw new Error("Extra charges must be a non-negative finite number.");
  }
  return roundCurrency(quotedPrice + extraCharges);
}

/**
 * Formats an order number as ORD-YYYYMMDD-XXXX in Asia/Kuala_Lumpur timezone.
 */
export function formatOrderNo(sequence: number, date: Date = new Date()): string {
  if (!Number.isInteger(sequence) || sequence < 1 || sequence > 9999) {
    throw new Error("Order sequence must be an integer between 1 and 9999.");
  }
  const compactDate = getMytCompactDate(date);
  return `ORD-${compactDate}-${String(sequence).padStart(4, "0")}`;
}

/**
 * Evaluates AI Workflow Supervisor anomaly flags for completed orders.
 * Triggers when:
 * 1) final_amount > quoted_price * 1.25
 * 2) photo_count === 0 on a completed (Job Done / Reviewed / Closed) order
 */
export function evaluateSupervisorFlags(params: {
  status: OrderStatus;
  quotedPrice: number;
  finalAmount: number | null | undefined;
  photoCount: number;
}): SupervisorFlag[] {
  const { status, quotedPrice, finalAmount, photoCount } = params;
  const completedStatuses: OrderStatus[] = ["Job Done", "Reviewed", "Closed"];
  if (!completedStatuses.includes(status)) {
    return [];
  }

  const flags: SupervisorFlag[] = [];

  if (
    typeof finalAmount === "number" &&
    quotedPrice > 0 &&
    finalAmount > roundCurrency(quotedPrice * SUPERVISOR_EXTRA_CHARGE_MULTIPLIER)
  ) {
    const pctOver = Math.round(((finalAmount - quotedPrice) / quotedPrice) * 100);
    flags.push({
      code: "HIGH_EXTRA_CHARGES",
      severity: "high",
      message: `Final amount (RM ${finalAmount.toFixed(2)}) exceeds quoted price (RM ${quotedPrice.toFixed(2)}) by ${pctOver}% (>25% threshold).`,
    });
  }

  if (photoCount === 0) {
    flags.push({
      code: "MISSING_PHOTOS",
      severity: "warning",
      message: "Job marked complete with 0 photo/document attachments uploaded.",
    });
  }

  return flags;
}
