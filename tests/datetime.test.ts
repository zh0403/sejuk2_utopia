import { describe, expect, it } from "vitest";
import { fromMytParts, getMytDateString, getMytRange } from "@/lib/datetime";

describe("Asia/Kuala_Lumpur (UTC+8) datetime helpers", () => {
  it("handles UTC midnight crossover accurately", () => {
    // 2026-12-18 01:18 MYT = 2026-12-17 17:18 UTC
    const mytEarlyMorning = new Date("2026-12-17T17:18:00.000Z");
    expect(getMytDateString(mytEarlyMorning)).toBe("2026-12-18");
  });

  it("computes today, this_week (Mon-Sun), and last_week (prev Mon-Sun) in MYT", () => {
    // Friday, 18 Dec 2026 01:18 MYT
    const anchor = fromMytParts(2026, 12, 18, 1, 18, 0);

    const today = getMytRange("today", anchor);
    expect(today.startDateMyt).toBe("2026-12-18");
    expect(today.endDateMyt).toBe("2026-12-18");
    expect(today.startIso).toBe("2026-12-17T16:00:00.000Z");

    const thisWeek = getMytRange("this_week", anchor);
    expect(thisWeek.startDateMyt).toBe("2026-12-14"); // Monday
    expect(thisWeek.endDateMyt).toBe("2026-12-20"); // Sunday

    const lastWeek = getMytRange("last_week", anchor);
    expect(lastWeek.startDateMyt).toBe("2026-12-07"); // Previous Monday
    expect(lastWeek.endDateMyt).toBe("2026-12-13"); // Previous Sunday
  });
});
