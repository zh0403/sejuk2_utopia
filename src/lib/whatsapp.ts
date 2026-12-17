import { formatMytDateTime } from "./datetime";

/**
 * Normalizes Malaysian phone numbers for wa.me deep links (e.g., "012-345 6789" -> "60123456789").
 */
export function normalizeMalaysianPhone(rawPhone: string): string {
  const digits = rawPhone.replace(/\D/g, "");
  if (digits.startsWith("60")) {
    return digits;
  }
  if (digits.startsWith("0")) {
    return `6${digits}`;
  }
  return digits;
}

export function buildAdminDispatchWhatsAppUrl(params: {
  technicianPhone: string;
  technicianName: string;
  orderNo: string;
  customerName: string;
  customerPhone: string;
  address: string;
  serviceType: string;
  quotedPrice: number;
  adminNotes?: string | null;
}): string {
  const phone = normalizeMalaysianPhone(params.technicianPhone);
  const lines = [
    `Hi ${params.technicianName}, new job assigned:`,
    `Order: ${params.orderNo}`,
    `Customer: ${params.customerName} (${params.customerPhone})`,
    `Service: ${params.serviceType}`,
    `Quoted: RM ${params.quotedPrice.toFixed(2)}`,
    `Address: ${params.address}`,
  ];
  if (params.adminNotes?.trim()) {
    lines.push(`Notes: ${params.adminNotes.trim()}`);
  }
  lines.push("Please update status in the Sejuk Sejuk Technician Portal.");
  return `https://wa.me/${phone}?text=${encodeURIComponent(lines.join("\n"))}`;
}

export function buildCustomerFeedbackWhatsAppUrl(params: {
  customerPhone: string;
  customerName: string;
  orderNo: string;
  technicianName: string;
  completedAt: string | Date;
}): string {
  const phone = normalizeMalaysianPhone(params.customerPhone);
  const formattedTime = formatMytDateTime(params.completedAt);
  const message = [
    `Hi ${params.customerName},`,
    `Job ${params.orderNo} has been completed by Technician ${params.technicianName} at ${formattedTime}.`,
    "Please check and leave feedback.",
    "Thank you!",
  ].join("\n");
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}
