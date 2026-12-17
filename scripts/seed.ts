import { config as loadEnv } from "dotenv";
import path from "path";
import { createClient } from "@supabase/supabase-js";
import {
  calculateFinalAmount,
  formatOrderNo,
} from "../src/lib/calculations";
import {
  fromMytParts,
  getMytDateString,
} from "../src/lib/datetime";
import { buildCustomerFeedbackWhatsAppUrl } from "../src/lib/whatsapp";
import type { OrderStatus, PaymentMethod } from "../src/lib/types";

loadEnv({ path: path.resolve(process.cwd(), ".env.local") });
loadEnv();

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  console.error(
    "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local"
  );
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const MYT_OFFSET_MS = 8 * 60 * 60 * 1000;

function mytDayOffset(daysOffset: number, hour: number, minute: number, now: Date): Date {
  const shifted = new Date(now.getTime() + MYT_OFFSET_MS);
  const target = new Date(
    Date.UTC(
      shifted.getUTCFullYear(),
      shifted.getUTCMonth(),
      shifted.getUTCDate() + daysOffset
    )
  );
  return fromMytParts(
    target.getUTCFullYear(),
    target.getUTCMonth() + 1,
    target.getUTCDate(),
    hour,
    minute,
    0,
    0
  );
}

interface SeedOrderSpec {
  bucket: "last_week" | "this_week" | "today";
  daySlot: number; // 0..6 within bucket
  hour: number;
  customerName: string;
  customerPhone: string;
  address: string;
  serviceType: string;
  problemDescription: string;
  quotedPrice: number;
  technicianName: "Ali" | "John" | "Bala" | "Yusoff" | null;
  status: OrderStatus;
  adminNotes?: string;
  isPostponed?: boolean;
  rescheduleCount?: number;
  rescheduleReason?: string;
  workDone?: string;
  extraCharges?: number;
  remarks?: string;
  paymentReceived?: boolean;
  paymentMethod?: PaymentMethod;
  photoCount?: number;
}

const TECHNICIANS = [
  { name: "Ali", phone: "012-3456701", branch: "Shah Alam" },
  { name: "John", phone: "012-3456702", branch: "Petaling Jaya" },
  { name: "Bala", phone: "012-3456703", branch: "Subang Jaya" },
  { name: "Yusoff", phone: "012-3456704", branch: "Cheras" },
] as const;

const ORDER_SPECS: SeedOrderSpec[] = [
  // ---- LAST WEEK (6 orders) ----
  {
    bucket: "last_week",
    daySlot: 0,
    hour: 10,
    customerName: "Ahmad Faizal",
    customerPhone: "012-8811201",
    address: "No. 12, Jalan Sejuk 4/2, Seksyen 4, Shah Alam",
    serviceType: "Aircond Cleaning",
    problemDescription: "1.5HP living room split unit blowing weak air and dusty filter",
    quotedPrice: 150,
    technicianName: "Ali",
    status: "Closed",
    workDone: "Full indoor blower cleaning, filter wash, drain pipe flush, outdoor coil rinse",
    extraCharges: 0,
    remarks: "Cooling restored to 18C outlet temp.",
    paymentReceived: true,
    paymentMethod: "DuitNow QR",
    photoCount: 2,
  },
  {
    bucket: "last_week",
    daySlot: 2,
    hour: 14,
    customerName: "Siti Nurhaliza Rahman",
    customerPhone: "019-7722302",
    address: "B-14-03, Residensi Vista Alam, Shah Alam",
    serviceType: "Repair",
    problemDescription: "Indoor unit leaking water onto bedroom wall every night",
    quotedPrice: 280,
    technicianName: "Ali",
    status: "Closed",
    workDone: "Cleared blocked condensate drain tray, replaced cracked PVC drain elbow and insulation",
    extraCharges: 30,
    remarks: "Replaced 2m Armaflex pipe insulation.",
    paymentReceived: true,
    paymentMethod: "Bank Transfer",
    photoCount: 2,
  },
  {
    bucket: "last_week",
    daySlot: 4,
    hour: 11,
    customerName: "Lim Wei Jian",
    customerPhone: "016-5533403",
    address: "No. 8, Jalan SS15/4B, Subang Jaya",
    serviceType: "Gas Refill",
    problemDescription: "Aircond running for 1 hour but room still warm",
    quotedPrice: 180,
    technicianName: "Ali",
    status: "Reviewed",
    workDone: "Pressure tested R32 circuit, tightened flare nut, topped up R32 refrigerant to spec",
    extraCharges: 0,
    remarks: "No active leak detected after soap test.",
    paymentReceived: true,
    paymentMethod: "Cash",
    photoCount: 1,
  },
  {
    bucket: "last_week",
    daySlot: 1,
    hour: 15,
    customerName: "Tan Mei Ling",
    customerPhone: "017-6644504",
    address: "No. 27, Jalan SS2/66, Petaling Jaya",
    serviceType: "Chemical Wash",
    problemDescription: "Musty smell and heavy mould build-up on 2HP Daikin unit",
    quotedPrice: 220,
    technicianName: "John",
    status: "Closed",
    workDone: "Dismantled indoor evaporator coil and fan drum for full alkaline chemical overhaul",
    extraCharges: 0,
    remarks: "Customer satisfied, smell completely gone.",
    paymentReceived: true,
    paymentMethod: "DuitNow QR",
    photoCount: 2,
  },
  {
    bucket: "last_week",
    daySlot: 3,
    hour: 10,
    customerName: "Klinik Pergigian Harmoni",
    customerPhone: "013-9955605",
    address: "No. 45A, Jalan USJ 10/1F, Taipan Business Centre, Subang Jaya",
    serviceType: "Installation",
    problemDescription: "Install new 2.5HP inverter cassette unit in treatment room 2",
    quotedPrice: 850,
    technicianName: "Bala",
    status: "Closed",
    adminNotes: "Commercial shoplot, bring 12ft ladder and vacuum pump.",
    workDone: "Mounted indoor/outdoor brackets, ran 15ft copper piping, vacuumed and commissioned unit",
    extraCharges: 70,
    remarks: "Additional 5ft copper pipe + PVC trunking approved by clinic manager.",
    paymentReceived: true,
    paymentMethod: "Bank Transfer",
    photoCount: 3,
  },
  {
    bucket: "last_week",
    daySlot: 5,
    hour: 13,
    customerName: "Rajeshwari Nair",
    customerPhone: "012-4466706",
    address: "A-09-11, EkoCheras Residence, Cheras",
    serviceType: "Repair",
    problemDescription: "Compressor trips DB breaker after 10 minutes of operation",
    quotedPrice: 250,
    technicianName: "Yusoff",
    status: "Closed",
    isPostponed: true,
    rescheduleCount: 1,
    rescheduleReason: "Customer requested reschedule due to condo management work permit",
    workDone: "Replaced faulty 35uF run capacitor and cleaned outdoor condenser fan",
    extraCharges: 0,
    remarks: "Amp draw stabilized at 5.2A.",
    paymentReceived: true,
    paymentMethod: "Card",
    photoCount: 1,
  },

  // ---- THIS WEEK EARLIER (9 orders) ----
  {
    bucket: "this_week",
    daySlot: 0,
    hour: 9,
    customerName: "Hafizuddin Bakar",
    customerPhone: "019-2277807",
    address: "No. 33, Jalan Putra Mahkota 7/6, Putra Heights",
    serviceType: "Chemical Wash",
    problemDescription: "2 units chemical wash (master bedroom + study)",
    quotedPrice: 240,
    technicianName: "Bala",
    status: "Reviewed",
    workDone: "Completed chemical wash on both 1.0HP Panasonic units and flushed drain lines",
    extraCharges: 0,
    remarks: "Both units running quietly.",
    paymentReceived: true,
    paymentMethod: "DuitNow QR",
    photoCount: 2,
  },
  {
    bucket: "this_week",
    daySlot: 1,
    hour: 11,
    customerName: "Wong Kah Chun",
    customerPhone: "016-3388908",
    address: "No. 19, Jalan PJS 11/20, Bandar Sunway",
    serviceType: "Aircond Cleaning",
    problemDescription: "Routine 6-month maintenance for 1.5HP York wall-mounted unit",
    quotedPrice: 160,
    technicianName: "Bala",
    status: "Reviewed",
    workDone: "Cleaned indoor coil, blower wheel, filter mesh, and outdoor condenser",
    extraCharges: 0,
    remarks: "Recommended chemical wash next visit.",
    paymentReceived: true,
    paymentMethod: "Cash",
    photoCount: 2,
  },
  {
    bucket: "this_week",
    daySlot: 1,
    hour: 16,
    customerName: "Restoran Nasi Kandar Maju",
    customerPhone: "012-7799009",
    address: "No. 2, Jalan Tengku Ampuan Zabedah D9/D, Shah Alam",
    serviceType: "Gas Refill",
    problemDescription: "Dining hall 3HP ceiling exposed unit not cooling",
    quotedPrice: 180,
    technicianName: "Bala",
    status: "Job Done",
    workDone: "Repaired pinhole copper leak, vacuumed system, and full R410A refrigerant recharge",
    extraCharges: 110, // RM 290 vs RM 180 quoted (+61% -> HIGH_EXTRA_CHARGES)
    remarks: "Required brazing and full gas recharge instead of simple top-up.",
    paymentReceived: true,
    paymentMethod: "Cash",
    photoCount: 2,
  },
  {
    bucket: "this_week",
    daySlot: 2,
    hour: 14,
    customerName: "Nurul Izzah Kamal",
    customerPhone: "018-1100110",
    address: "C-22-08, HighPark Suites, Kelana Jaya",
    serviceType: "Repair",
    problemDescription: "Indoor PCB error code U4 blinking, unit shuts down",
    quotedPrice: 300,
    technicianName: "Bala",
    status: "Job Done",
    workDone: "Replaced communication wire between indoor and outdoor boards and reset PCB",
    extraCharges: 0,
    remarks: "Tested 30 mins without fault. Forgot to snap photos before leaving condo.",
    paymentReceived: true,
    paymentMethod: "DuitNow QR",
    photoCount: 0, // MISSING_PHOTOS supervisor flag
  },
  {
    bucket: "this_week",
    daySlot: 0,
    hour: 14,
    customerName: "Chong Siew Fen",
    customerPhone: "012-6611211",
    address: "No. 51, Jalan Setia Impian U13/4, Setia Alam",
    serviceType: "Chemical Wash",
    problemDescription: "Ice forming on indoor coil after 20 minutes",
    quotedPrice: 200,
    technicianName: "Ali",
    status: "Reviewed",
    workDone: "Full chemical wash of clogged evaporator coil and minor R32 top-up",
    extraCharges: 20,
    remarks: "Airflow restored, icing issue resolved.",
    paymentReceived: true,
    paymentMethod: "Bank Transfer",
    photoCount: 2,
  },
  {
    bucket: "this_week",
    daySlot: 2,
    hour: 10,
    customerName: "Syed Azman Al-Habshi",
    customerPhone: "019-8822312",
    address: "No. 14, Jalan BU 11/8, Bandar Utama, Petaling Jaya",
    serviceType: "Aircond Cleaning",
    problemDescription: "Normal service for bedroom 1.0HP inverter unit",
    quotedPrice: 150,
    technicianName: "John",
    status: "Job Done",
    workDone: "Normal cleaning of filter, cover, blower, and drain pipe flush",
    extraCharges: 0,
    remarks: "Phone battery died on site so no completion photo uploaded.",
    paymentReceived: true,
    paymentMethod: "Cash",
    photoCount: 0, // MISSING_PHOTOS supervisor flag
  },
  {
    bucket: "this_week",
    daySlot: 2,
    hour: 16,
    customerName: "Pejabat Guaman Lee & Partners",
    customerPhone: "016-4433413",
    address: "Unit 18-05, Menara PJ8, Petaling Jaya",
    serviceType: "Repair",
    problemDescription: "Conference room aircond loud rattling noise from fan motor",
    quotedPrice: 260,
    technicianName: "John",
    status: "Job Done",
    workDone: "Replaced worn indoor fan motor bearing and fan blade assembly",
    extraCharges: 120, // RM 380 vs RM 260 quoted (+46% -> HIGH_EXTRA_CHARGES)
    remarks: "Original fan blade was cracked; replaced with OEM part.",
    paymentReceived: false,
    photoCount: 1,
  },
  {
    bucket: "this_week",
    daySlot: 1,
    hour: 10,
    customerName: "Mohd Khairul Nizam",
    customerPhone: "013-5544514",
    address: "No. 9, Jalan Damai Perdana 1/4, Cheras",
    serviceType: "Inspection",
    problemDescription: "Pre-renovation inspection for 4 concealed copper piping points",
    quotedPrice: 120,
    technicianName: "Yusoff",
    status: "Reviewed",
    workDone: "Pressure tested all 4 concealed copper lines at 350 PSI; 1 line requires rerouting",
    extraCharges: 0,
    remarks: "Sent quotation recommendation to admin.",
    paymentReceived: true,
    paymentMethod: "DuitNow QR",
    photoCount: 1,
  },
  {
    bucket: "this_week",
    daySlot: 2,
    hour: 15,
    customerName: "Farah Diyanah Zulkifli",
    customerPhone: "017-9955615",
    address: "No. 22, Jalan Alam Damai 6, Cheras",
    serviceType: "Aircond Cleaning",
    problemDescription: "Living hall 2.0HP unit dripping water intermittently",
    quotedPrice: 180,
    technicianName: "Yusoff",
    status: "Assigned",
    adminNotes: "Call 30 mins before arrival.",
    isPostponed: true,
    rescheduleCount: 2,
    rescheduleReason: "Customer unavailable twice; rescheduled to next available slot",
  },

  // ---- TODAY (5 orders) ----
  {
    bucket: "today",
    daySlot: 0,
    hour: 9,
    customerName: "Goh Boon Keat",
    customerPhone: "012-3366716",
    address: "No. 6, Jalan USJ 6/2G, Subang Jaya",
    serviceType: "Aircond Cleaning",
    problemDescription: "Master bedroom 1.5HP unit noisy airflow and weak cooling",
    quotedPrice: 160,
    technicianName: "Bala",
    status: "Job Done",
    workDone: "Cleaned blower fan and evaporator fins, cleared drain line blockage",
    extraCharges: 0,
    remarks: "Completed on schedule.",
    paymentReceived: true,
    paymentMethod: "DuitNow QR",
    photoCount: 2,
  },
  {
    bucket: "today",
    daySlot: 0,
    hour: 11,
    customerName: "Zainab Binti Ismail",
    customerPhone: "019-4477817",
    address: "No. 18, Jalan Plumbum 7/98, Seksyen 7, Shah Alam",
    serviceType: "Gas Refill",
    problemDescription: "Outdoor pipe frosting up and room not reaching 24C",
    quotedPrice: 190,
    technicianName: "Ali",
    status: "Job Done",
    workDone: "Checked flare joints, topped up R32 refrigerant, verified superheat and amp draw",
    extraCharges: 0,
    remarks: "Cooling back to normal.",
    paymentReceived: true,
    paymentMethod: "Cash",
    photoCount: 1,
  },
  {
    bucket: "today",
    daySlot: 0,
    hour: 13,
    customerName: "Kevin Subramaniam",
    customerPhone: "016-8888918",
    address: "D-07-02, Tropicana Grande, Petaling Jaya",
    serviceType: "Chemical Wash",
    problemDescription: "Full chemical wash for 2.0HP Mitsubishi inverter unit",
    quotedPrice: 240,
    technicianName: "John",
    status: "In Progress",
    adminNotes: "Register at Guard House B with IC.",
  },
  {
    bucket: "today",
    daySlot: 0,
    hour: 14,
    customerName: "Aisyah Humaira",
    customerPhone: "013-2299019",
    address: "No. 41, Jalan Cheras Hartamas 3, Cheras",
    serviceType: "Repair",
    problemDescription: "Remote signal not responding and louvers stuck half-open",
    quotedPrice: 320,
    technicianName: "Yusoff",
    status: "Assigned",
    adminNotes: "Bring spare swing motor and IR receiver sensor.",
  },
  {
    bucket: "today",
    daySlot: 0,
    hour: 15,
    customerName: "Kafe Kopi Sejuk",
    customerPhone: "012-9900120",
    address: "No. 15G, Jalan Telawi 3, Bangsar, Kuala Lumpur",
    serviceType: "Installation",
    problemDescription: "New 2.0HP inverter wall unit installation for back prep kitchen",
    quotedPrice: 950,
    technicianName: null,
    status: "New",
    adminNotes: "Awaiting technician assignment for afternoon slot.",
  },
];

async function seed() {
  const now = new Date();
  const shiftedNow = new Date(now.getTime() + MYT_OFFSET_MS);
  const dayOfWeekMon0 = (shiftedNow.getUTCDay() + 6) % 7;

  console.log(
    `Seeding Sejuk Sejuk Service database (anchor MYT date: ${getMytDateString(now)})...`
  );

  // Clear existing demo data in dependency order for idempotency
  const tables = [
    "audit_logs",
    "job_attachments",
    "service_completions",
    "orders",
    "technicians",
  ] as const;

  for (const table of tables) {
    const { error } = await supabase
      .from(table)
      .delete()
      .neq("id", "00000000-0000-0000-0000-000000000000");
    if (error) {
      throw new Error(`Failed clearing ${table}: ${error.message}`);
    }
  }

  // Insert technicians
  const { data: techRows, error: techError } = await supabase
    .from("technicians")
    .insert(TECHNICIANS.map((t) => ({ ...t, active: true })))
    .select("*");

  if (techError || !techRows) {
    throw new Error(`Failed inserting technicians: ${techError?.message}`);
  }

  const techByName = new Map(techRows.map((t) => [t.name, t]));
  const seqByDate = new Map<string, number>();

  let createdCount = 0;

  for (const spec of ORDER_SPECS) {
    let daysOffset: number;
    let hour = spec.hour;

    if (spec.bucket === "last_week") {
      // Strictly inside last week (Monday..Sunday)
      daysOffset = -(dayOfWeekMon0 + 7) + Math.min(spec.daySlot, 6);
    } else if (spec.bucket === "this_week") {
      if (dayOfWeekMon0 === 0) {
        // Today is Monday -> place earlier today so it stays in this_week
        daysOffset = 0;
        hour = Math.max(8, Math.min(spec.hour, 12));
      } else {
        // Spread across Monday .. yesterday
        const slot = spec.daySlot % dayOfWeekMon0;
        daysOffset = -dayOfWeekMon0 + slot;
      }
    } else {
      daysOffset = 0;
    }

    const baseDate = mytDayOffset(daysOffset, hour, 0, now);
    const dateKey = getMytDateString(baseDate);
    const nextSeq = (seqByDate.get(dateKey) ?? 0) + 1;
    seqByDate.set(dateKey, nextSeq);
    const orderNo = formatOrderNo(nextSeq, baseDate);

    const tech = spec.technicianName ? techByName.get(spec.technicianName) ?? null : null;

    const createdAt = new Date(baseDate.getTime() - 90 * 60 * 1000).toISOString();
    const assignedAt =
      spec.status !== "New" && tech
        ? new Date(baseDate.getTime() - 75 * 60 * 1000).toISOString()
        : null;
    const startedAt =
      ["In Progress", "Job Done", "Reviewed", "Closed"].includes(spec.status)
        ? new Date(baseDate.getTime() - 45 * 60 * 1000).toISOString()
        : null;
    const completedAt =
      ["Job Done", "Reviewed", "Closed"].includes(spec.status)
        ? baseDate.toISOString()
        : null;
    const reviewedAt =
      ["Reviewed", "Closed"].includes(spec.status)
        ? new Date(baseDate.getTime() + 45 * 60 * 1000).toISOString()
        : null;
    const closedAt =
      spec.status === "Closed"
        ? new Date(baseDate.getTime() + 90 * 60 * 1000).toISOString()
        : null;

    const { data: orderRow, error: orderError } = await supabase
      .from("orders")
      .insert({
        order_no: orderNo,
        customer_name: spec.customerName,
        customer_phone: spec.customerPhone,
        address: spec.address,
        service_type: spec.serviceType,
        problem_description: spec.problemDescription,
        quoted_price: spec.quotedPrice,
        assigned_technician_id: tech?.id ?? null,
        status: spec.status,
        admin_notes: spec.adminNotes ?? null,
        is_postponed: spec.isPostponed ?? false,
        reschedule_count: spec.rescheduleCount ?? 0,
        reschedule_reason: spec.rescheduleReason ?? null,
        scheduled_for: baseDate.toISOString(),
        assigned_at: assignedAt,
        started_at: startedAt,
        completed_at: completedAt,
        reviewed_at: reviewedAt,
        closed_at: closedAt,
        created_at: createdAt,
      })
      .select("*")
      .single();

    if (orderError || !orderRow) {
      throw new Error(`Failed inserting order ${orderNo}: ${orderError?.message}`);
    }

    // Build chronological audit log entries for this order
    const auditRows: Array<{
      order_id: string;
      actor_role: "Admin" | "Technician" | "Manager" | "System";
      actor_name: string;
      action: string;
      from_status: string | null;
      to_status: string | null;
      metadata: Record<string, unknown>;
      created_at: string;
    }> = [
      {
        order_id: orderRow.id,
        actor_role: "Admin",
        actor_name: "Admin Desk",
        action: "ORDER_CREATED",
        from_status: null,
        to_status: "New",
        metadata: { order_no: orderNo, quoted_price: spec.quotedPrice },
        created_at: createdAt,
      },
    ];

    if (assignedAt && tech) {
      auditRows.push({
        order_id: orderRow.id,
        actor_role: "Admin",
        actor_name: "Admin Desk",
        action: "STATUS_TRANSITION",
        from_status: "New",
        to_status: "Assigned",
        metadata: { technician_name: tech.name },
        created_at: assignedAt,
      });
    }

    if (spec.isPostponed && assignedAt) {
      auditRows.push({
        order_id: orderRow.id,
        actor_role: "Admin",
        actor_name: "Admin Desk",
        action: "ORDER_RESCHEDULED",
        from_status: "Assigned",
        to_status: "Assigned",
        metadata: {
          reschedule_count: spec.rescheduleCount ?? 1,
          reason: spec.rescheduleReason ?? "Customer requested reschedule",
        },
        created_at: new Date(new Date(assignedAt).getTime() + 10 * 60 * 1000).toISOString(),
      });
    }

    if (startedAt && tech) {
      auditRows.push({
        order_id: orderRow.id,
        actor_role: "Technician",
        actor_name: tech.name,
        action: "STATUS_TRANSITION",
        from_status: "Assigned",
        to_status: "In Progress",
        metadata: {},
        created_at: startedAt,
      });
    }

    if (completedAt && tech) {
      const extraCharges = spec.extraCharges ?? 0;
      const finalAmount = calculateFinalAmount(spec.quotedPrice, extraCharges);
      const feedbackUrl = buildCustomerFeedbackWhatsAppUrl({
        customerPhone: spec.customerPhone,
        customerName: spec.customerName,
        orderNo,
        technicianName: tech.name,
        completedAt,
      });

      const { error: compError } = await supabase
        .from("service_completions")
        .insert({
          order_id: orderRow.id,
          technician_id: tech.id,
          work_done: spec.workDone ?? `${spec.serviceType} completed`,
          extra_charges: extraCharges,
          final_amount: finalAmount,
          remarks: spec.remarks ?? null,
          payment_received: spec.paymentReceived ?? false,
          payment_amount: spec.paymentReceived ? finalAmount : null,
          payment_method: spec.paymentReceived ? spec.paymentMethod ?? "Cash" : null,
          whatsapp_feedback_url: feedbackUrl,
          completed_at: completedAt,
        });

      if (compError) {
        throw new Error(
          `Failed inserting completion for ${orderNo}: ${compError.message}`
        );
      }

      const photoCount = spec.photoCount ?? 0;
      if (photoCount > 0) {
        const attachments = Array.from({ length: photoCount }, (_, idx) => {
          const fileName = `${orderNo.toLowerCase()}-proof-${idx + 1}.jpg`;
          return {
            order_id: orderRow.id,
            file_name: fileName,
            file_path: `seed/${orderNo}/${fileName}`,
            public_url: `${SUPABASE_URL}/storage/v1/object/public/job-attachments/seed/${orderNo}/${fileName}`,
            mime_type: "image/jpeg",
            file_size_bytes: 245_000 + idx * 18_500,
            attachment_type: "work_proof" as const,
            uploaded_by: tech.name,
            created_at: completedAt,
          };
        });
        const { error: attError } = await supabase
          .from("job_attachments")
          .insert(attachments);
        if (attError) {
          throw new Error(
            `Failed inserting attachments for ${orderNo}: ${attError.message}`
          );
        }
      }

      auditRows.push({
        order_id: orderRow.id,
        actor_role: "Technician",
        actor_name: tech.name,
        action: "JOB_COMPLETED",
        from_status: "In Progress",
        to_status: "Job Done",
        metadata: {
          quoted_price: spec.quotedPrice,
          extra_charges: extraCharges,
          final_amount: finalAmount,
          photo_count: photoCount,
        },
        created_at: completedAt,
      });

      auditRows.push({
        order_id: orderRow.id,
        actor_role: "System",
        actor_name: "Workflow Trigger",
        action: "MANAGER_NOTIFIED",
        from_status: "Job Done",
        to_status: "Job Done",
        metadata: {
          whatsapp_feedback_url: feedbackUrl,
          channel: "manager_review_queue",
        },
        created_at: new Date(new Date(completedAt).getTime() + 1000).toISOString(),
      });
    }

    if (reviewedAt) {
      auditRows.push({
        order_id: orderRow.id,
        actor_role: "Manager",
        actor_name: "Ops Manager",
        action: "STATUS_TRANSITION",
        from_status: "Job Done",
        to_status: "Reviewed",
        metadata: { verified_by: "Ops Manager" },
        created_at: reviewedAt,
      });
    }

    if (closedAt) {
      auditRows.push({
        order_id: orderRow.id,
        actor_role: "Manager",
        actor_name: "Ops Manager",
        action: "STATUS_TRANSITION",
        from_status: "Reviewed",
        to_status: "Closed",
        metadata: { archived_by: "Ops Manager" },
        created_at: closedAt,
      });
    }

    const { error: auditError } = await supabase
      .from("audit_logs")
      .insert(auditRows);
    if (auditError) {
      throw new Error(
        `Failed inserting audit logs for ${orderNo}: ${auditError.message}`
      );
    }

    createdCount += 1;
  }

  console.log(
    `Seed complete: ${techRows.length} technicians, ${createdCount} orders with completions, attachments, and audit logs.`
  );
}

seed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
