import { describe, expect, it } from "vitest";
import {
  buildAdminDispatchWhatsAppUrl,
  buildCustomerFeedbackWhatsAppUrl,
  normalizeMalaysianPhone,
} from "@/lib/whatsapp";

describe("WhatsApp deep-link builders", () => {
  it("normalizes Malaysian phone numbers to 60xxxxxxxxx", () => {
    expect(normalizeMalaysianPhone("012-345 6789")).toBe("60123456789");
    expect(normalizeMalaysianPhone("+60 19-772-2302")).toBe("60197722302");
  });

  it("generates pre-filled admin dispatch link for technician", () => {
    const raw = buildAdminDispatchWhatsAppUrl({
      technicianPhone: "012-3456701",
      technicianName: "Ali",
      orderNo: "ORD-20261218-0001",
      customerName: "Ahmad",
      customerPhone: "012-8811201",
      address: "No. 12, Jalan Sejuk, Shah Alam",
      serviceType: "Aircond Cleaning",
      quotedPrice: 150,
    });
    const parsed = new URL(raw);
    expect(parsed.hostname).toBe("wa.me");
    expect(parsed.pathname).toBe("/60123456701");
    const text = parsed.searchParams.get("text") ?? "";
    expect(text).toContain("ORD-20261218-0001");
    expect(text).toContain("RM 150.00");
  });

  it("generates pre-filled customer feedback link on Job Done", () => {
    const raw = buildCustomerFeedbackWhatsAppUrl({
      customerPhone: "012-8811201",
      customerName: "Ahmad",
      orderNo: "ORD-20261218-0001",
      technicianName: "Ali",
      completedAt: "2026-12-18T06:30:00.000Z",
    });
    const parsed = new URL(raw);
    expect(parsed.hostname).toBe("wa.me");
    expect(parsed.pathname).toBe("/60128811201");
    const text = parsed.searchParams.get("text") ?? "";
    expect(text).toContain("Hi Ahmad,");
    expect(text).toContain("Job ORD-20261218-0001 has been completed by Technician Ali");
    expect(text).toContain("Please check and leave feedback.");
  });
});
