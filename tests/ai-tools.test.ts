import { describe, expect, it } from "vitest";
import { AI_TOOL_DECLARATIONS } from "@/lib/ai/tool-schemas";
import { evaluateSupervisorFlags } from "@/lib/calculations";
import { fromMytParts } from "@/lib/datetime";
import {
  OPS_TOOL_NAMES,
  executeDeterministicOpsQuery,
  type OpsDataProvider,
} from "@/lib/ops-queries";
import type { Order, Technician } from "@/lib/types";

const TECHS: Technician[] = [
  {
    id: "t-ali",
    name: "Ali",
    phone: "012-3456701",
    branch: "Shah Alam",
    active: true,
    created_at: "2026-12-01T00:00:00Z",
  },
  {
    id: "t-bala",
    name: "Bala",
    phone: "012-3456703",
    branch: "Subang Jaya",
    active: true,
    created_at: "2026-12-01T00:00:00Z",
  },
];

// Anchor: Friday, 18 Dec 2026 12:00 MYT
const ANCHOR = fromMytParts(2026, 12, 18, 12, 0, 0);

function makeOrder(
  partial: Partial<Order> & { id: string; order_no: string }
): Order {
  const status = partial.status ?? "Job Done";
  const quoted = partial.quoted_price ?? 180;
  const finalAmt = partial.completion?.final_amount ?? quoted;
  const photos = partial.attachments ?? [];

  return {
    customer_name: "Test Customer",
    customer_phone: "012-0000000",
    address: "Shah Alam",
    service_type: "Aircond Cleaning",
    problem_description: "Not cold",
    quoted_price: quoted,
    assigned_technician_id: "t-ali",
    status,
    admin_notes: null,
    is_postponed: false,
    reschedule_count: 0,
    reschedule_reason: null,
    scheduled_for: ANCHOR.toISOString(),
    assigned_at: ANCHOR.toISOString(),
    started_at: ANCHOR.toISOString(),
    completed_at: ANCHOR.toISOString(),
    reviewed_at: null,
    closed_at: null,
    created_at: ANCHOR.toISOString(),
    updated_at: ANCHOR.toISOString(),
    technician: TECHS[0],
    completion: null,
    attachments: photos,
    supervisor_flags: evaluateSupervisorFlags({
      status,
      quotedPrice: quoted,
      finalAmount: finalAmt,
      photoCount: photos.length,
    }),
    ...partial,
  };
}

const MOCK_ORDERS: Order[] = [
  makeOrder({
    id: "o-1",
    order_no: "ORD-20261210-0001",
    service_type: "Aircond Cleaning",
    assigned_technician_id: "t-ali",
    technician: TECHS[0],
    status: "Closed",
    quoted_price: 150,
    completed_at: fromMytParts(2026, 12, 10, 14, 0, 0).toISOString(),
    attachments: [
      {
        id: "a-1",
        order_id: "o-1",
        file_name: "proof.jpg",
        file_path: "orders/o-1/proof.jpg",
        public_url: "/storage/orders/o-1/proof.jpg",
        mime_type: "image/jpeg",
        file_size_bytes: 1000,
        attachment_type: "work_proof",
        uploaded_by: "Ali",
        created_at: fromMytParts(2026, 12, 10, 14, 0, 0).toISOString(),
      },
    ],
  }),
  makeOrder({
    id: "o-2",
    order_no: "ORD-20261216-0001",
    service_type: "Gas Refill",
    assigned_technician_id: "t-bala",
    technician: TECHS[1],
    status: "Job Done",
    quoted_price: 180,
    completed_at: fromMytParts(2026, 12, 16, 15, 0, 0).toISOString(),
    completion: {
      id: "c-2",
      order_id: "o-2",
      technician_id: "t-bala",
      work_done: "Full recharge",
      extra_charges: 110,
      final_amount: 290,
      remarks: null,
      payment_received: true,
      payment_amount: 290,
      payment_method: "Cash",
      whatsapp_feedback_url: null,
      completed_at: fromMytParts(2026, 12, 16, 15, 0, 0).toISOString(),
      created_at: fromMytParts(2026, 12, 16, 15, 0, 0).toISOString(),
    },
    attachments: [],
  }),
  makeOrder({
    id: "o-3",
    order_no: "ORD-20261218-0001",
    service_type: "Repair",
    assigned_technician_id: "t-bala",
    technician: TECHS[1],
    status: "Job Done",
    quoted_price: 200,
    completed_at: fromMytParts(2026, 12, 18, 10, 0, 0).toISOString(),
    attachments: [
      {
        id: "a-3",
        order_id: "o-3",
        file_name: "proof3.jpg",
        file_path: "orders/o-3/proof3.jpg",
        public_url: "/storage/orders/o-3/proof3.jpg",
        mime_type: "image/jpeg",
        file_size_bytes: 1000,
        attachment_type: "work_proof",
        uploaded_by: "Bala",
        created_at: fromMytParts(2026, 12, 18, 10, 0, 0).toISOString(),
      },
    ],
  }),
  makeOrder({
    id: "o-4",
    order_no: "ORD-20261218-0002",
    service_type: "Inspection",
    assigned_technician_id: "t-ali",
    technician: TECHS[0],
    status: "Assigned",
    is_postponed: true,
    reschedule_count: 1,
    reschedule_reason: "Customer unavailable",
    completed_at: null,
  }),
];

const mockProvider: OpsDataProvider = {
  async getTechnicians() {
    return TECHS;
  },
  async getOrders(filters) {
    return MOCK_ORDERS.filter((o) => {
      if (filters?.status && o.status !== filters.status) return false;
      if (
        filters?.technicianId &&
        o.assigned_technician_id !== filters.technicianId
      ) {
        return false;
      }
      return true;
    });
  },
};

describe("deterministic ops-queries and Gemini schema contract", () => {
  it("maps every Gemini tool schema 1-to-1 to the deterministic registry", () => {
    const schemaNames = AI_TOOL_DECLARATIONS.map((d) => d.name).sort();
    const registryNames = [...OPS_TOOL_NAMES].sort();
    expect(schemaNames).toEqual(registryNames);
  });

  it("retrieves technician completed jobs for last_week in MYT", async () => {
    const res = await executeDeterministicOpsQuery(
      "get_technician_completed_jobs",
      { technician_name: "Ali", time_range: "last_week" },
      mockProvider,
      ANCHOR
    );
    expect(res.found).toBe(true);
    expect(res.total_completed).toBe(1);
    expect((res.jobs as Array<{ order_no: string }>)[0].order_no).toBe(
      "ORD-20261210-0001"
    );
  });

  it("ranks technicians correctly in get_technician_leaderboard for this_week", async () => {
    const res = await executeDeterministicOpsQuery(
      "get_technician_leaderboard",
      { time_range: "this_week" },
      mockProvider,
      ANCHOR
    );
    const board = res.leaderboard as Array<{
      technician: string;
      jobs_completed: number;
    }>;
    expect(board[0].technician).toBe("Bala");
    expect(board[0].jobs_completed).toBe(2);
  });

  it("computes daily summary for today in MYT", async () => {
    const res = await executeDeterministicOpsQuery(
      "get_daily_summary",
      {},
      mockProvider,
      ANCHOR
    );
    expect(res.date_myt).toBe("2026-12-18");
    expect(res.completed_count).toBe(1);
  });

  it("returns supervisor-flagged orders filtered by flag_type", async () => {
    const res = await executeDeterministicOpsQuery(
      "get_flagged_orders",
      { flag_type: "HIGH_EXTRA_CHARGES" },
      mockProvider,
      ANCHOR
    );
    expect(res.flagged_count).toBe(1);
    expect((res.orders as Array<{ order_no: string }>)[0].order_no).toBe(
      "ORD-20261216-0001"
    );
  });

  it("filters orders by status and postponed_only", async () => {
    const res = await executeDeterministicOpsQuery(
      "get_orders_by_status",
      { status: "Assigned", postponed_only: true },
      mockProvider,
      ANCHOR
    );
    expect(res.count).toBe(1);
    expect((res.orders as Array<{ order_no: string }>)[0].order_no).toBe(
      "ORD-20261218-0002"
    );
  });

  it("rejects unknown tool names", async () => {
    const res = await executeDeterministicOpsQuery(
      "drop_all_tables",
      {},
      mockProvider,
      ANCHOR
    );
    expect(String(res.error)).toContain("Unknown tool");
  });
});
