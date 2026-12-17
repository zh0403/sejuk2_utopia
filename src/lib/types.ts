export const ORDER_STATUSES = [
  "New",
  "Assigned",
  "In Progress",
  "Job Done",
  "Reviewed",
  "Closed",
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ROLES = ["Admin", "Technician", "Manager"] as const;
export type Role = (typeof ROLES)[number];

export const SERVICE_TYPES = [
  "Aircond Cleaning",
  "Chemical Wash",
  "Repair",
  "Gas Refill",
  "Installation",
  "Inspection",
] as const;

export type ServiceType = (typeof SERVICE_TYPES)[number];

export const PAYMENT_METHODS = [
  "Cash",
  "DuitNow QR",
  "Bank Transfer",
  "Card",
] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export interface ActorContext {
  role: Role;
  name: string;
  technicianId?: string | null;
}

export interface Technician {
  id: string;
  name: string;
  phone: string;
  branch: string;
  active: boolean;
  created_at: string;
}

export interface ServiceCompletion {
  id: string;
  order_id: string;
  technician_id: string;
  work_done: string;
  extra_charges: number;
  final_amount: number;
  remarks: string | null;
  payment_received: boolean;
  payment_amount: number | null;
  payment_method: PaymentMethod | null;
  whatsapp_feedback_url: string | null;
  completed_at: string;
  created_at: string;
}

export interface JobAttachment {
  id: string;
  order_id: string;
  file_name: string;
  file_path: string;
  public_url: string;
  mime_type: string;
  file_size_bytes: number;
  attachment_type: "work_proof" | "receipt";
  uploaded_by: string;
  created_at: string;
}

export interface AuditLog {
  id: string;
  order_id: string | null;
  actor_role: Role | "System";
  actor_name: string;
  action: string;
  from_status: OrderStatus | null;
  to_status: OrderStatus | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface Order {
  id: string;
  order_no: string;
  customer_name: string;
  customer_phone: string;
  address: string;
  service_type: string;
  problem_description: string;
  quoted_price: number;
  assigned_technician_id: string | null;
  status: OrderStatus;
  admin_notes: string | null;
  is_postponed: boolean;
  reschedule_count: number;
  reschedule_reason: string | null;
  scheduled_for: string | null;
  assigned_at: string | null;
  started_at: string | null;
  completed_at: string | null;
  reviewed_at: string | null;
  closed_at: string | null;
  created_at: string;
  updated_at: string;
  technician?: Technician | null;
  completion?: ServiceCompletion | null;
  attachments?: JobAttachment[];
  supervisor_flags?: SupervisorFlag[];
}

export type SupervisorFlagCode = "HIGH_EXTRA_CHARGES" | "MISSING_PHOTOS";

export interface SupervisorFlag {
  code: SupervisorFlagCode;
  severity: "warning" | "high";
  message: string;
}
