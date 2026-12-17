import { describe, expect, it } from "vitest";
import {
  calculateFinalAmount,
  evaluateSupervisorFlags,
  formatOrderNo,
} from "@/lib/calculations";
import { fromMytParts } from "@/lib/datetime";

describe("server-side calculations and supervisor flags", () => {
  it("calculates final amount accurately with currency rounding", () => {
    expect(calculateFinalAmount(180, 0)).toBe(180);
    expect(calculateFinalAmount(180.1, 20.2)).toBe(200.3);
    expect(calculateFinalAmount(260, 120.55)).toBe(380.55);
  });

  it("rejects negative quoted prices or extra charges", () => {
    expect(() => calculateFinalAmount(-10, 0)).toThrow();
    expect(() => calculateFinalAmount(150, -5)).toThrow();
  });

  it("formats ORD-YYYYMMDD-XXXX in MYT timezone", () => {
    // 2026-12-18 01:00 MYT is 2026-12-17 17:00 UTC -> must still format as 20261218
    const dt = fromMytParts(2026, 12, 18, 1, 0, 0);
    expect(formatOrderNo(7, dt)).toBe("ORD-20261218-0007");
  });

  it("flags final_amount strictly greater than quoted_price * 1.25", () => {
    // Exactly 1.25x (200 * 1.25 = 250) -> NOT flagged
    const atBoundary = evaluateSupervisorFlags({
      status: "Job Done",
      quotedPrice: 200,
      finalAmount: 250,
      photoCount: 2,
    });
    expect(atBoundary).toHaveLength(0);

    // Above 1.25x (200 * 1.25 = 250, final = 250.01) -> FLAGGED
    const aboveBoundary = evaluateSupervisorFlags({
      status: "Job Done",
      quotedPrice: 200,
      finalAmount: 250.01,
      photoCount: 2,
    });
    expect(aboveBoundary.map((f) => f.code)).toEqual(["HIGH_EXTRA_CHARGES"]);
  });

  it("flags completed orders with 0 photos and ignores non-completed orders", () => {
    const missingPhotos = evaluateSupervisorFlags({
      status: "Job Done",
      quotedPrice: 150,
      finalAmount: 150,
      photoCount: 0,
    });
    expect(missingPhotos.map((f) => f.code)).toEqual(["MISSING_PHOTOS"]);

    const bothFlags = evaluateSupervisorFlags({
      status: "Reviewed",
      quotedPrice: 180,
      finalAmount: 290,
      photoCount: 0,
    });
    expect(bothFlags.map((f) => f.code)).toEqual([
      "HIGH_EXTRA_CHARGES",
      "MISSING_PHOTOS",
    ]);

    const inProgress = evaluateSupervisorFlags({
      status: "In Progress",
      quotedPrice: 180,
      finalAmount: null,
      photoCount: 0,
    });
    expect(inProgress).toHaveLength(0);
  });
});
