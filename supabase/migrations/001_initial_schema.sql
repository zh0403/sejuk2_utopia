-- ============================================================================
-- Sejuk Sejuk Service Sdn Bhd — Operations System Initial Schema
-- Run this script once in the Supabase Dashboard -> SQL Editor
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Technicians
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.technicians (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  phone TEXT NOT NULL,
  branch TEXT NOT NULL DEFAULT 'Shah Alam',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 2. Service Orders
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_no TEXT NOT NULL UNIQUE, 
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  address TEXT NOT NULL,
  service_type TEXT NOT NULL,
  problem_description TEXT NOT NULL,
  quoted_price NUMERIC(10, 2) NOT NULL CHECK (quoted_price >= 0),
  assigned_technician_id UUID REFERENCES public.technicians(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'New' CHECK (
    status IN ('New', 'Assigned', 'In Progress', 'Job Done', 'Reviewed', 'Closed')
  ),
  admin_notes TEXT,
  is_postponed BOOLEAN NOT NULL DEFAULT FALSE,
  reschedule_count INTEGER NOT NULL DEFAULT 0 CHECK (reschedule_count >= 0),
  reschedule_reason TEXT,
  scheduled_for TIMESTAMPTZ,
  assigned_at TIMESTAMPTZ,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  reviewed_at TIMESTAMPTZ,
  closed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 3. Service Completions (1:1 with orders once Job Done)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.service_completions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE CASCADE,
  technician_id UUID NOT NULL REFERENCES public.technicians(id) ON DELETE RESTRICT,
  work_done TEXT NOT NULL,
  extra_charges NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (extra_charges >= 0),
  final_amount NUMERIC(10, 2) NOT NULL CHECK (final_amount >= 0),
  remarks TEXT,
  payment_received BOOLEAN NOT NULL DEFAULT FALSE,
  payment_amount NUMERIC(10, 2) CHECK (payment_amount IS NULL OR payment_amount >= 0),
  payment_method TEXT CHECK (
    payment_method IS NULL OR payment_method IN ('Cash', 'DuitNow QR', 'Bank Transfer', 'Card')
  ),
  whatsapp_feedback_url TEXT,
  completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 4. Job Attachments (<= 6 photos / video / PDF per order)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.job_attachments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  file_path TEXT NOT NULL,
  public_url TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_size_bytes BIGINT NOT NULL DEFAULT 0 CHECK (file_size_bytes >= 0),
  attachment_type TEXT NOT NULL DEFAULT 'work_proof' CHECK (
    attachment_type IN ('work_proof', 'receipt')
  ),
  uploaded_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 5. Audit Logs (every order creation, assignment, status transition, notice)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID REFERENCES public.orders(id) ON DELETE CASCADE,
  actor_role TEXT NOT NULL CHECK (actor_role IN ('Admin', 'Technician', 'Manager', 'System')),
  actor_name TEXT NOT NULL,
  action TEXT NOT NULL,
  from_status TEXT,
  to_status TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- Triggers: updated_at + max 6 attachments per order
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_orders_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_orders_updated_at ON public.orders;
CREATE TRIGGER trg_orders_updated_at
  BEFORE UPDATE ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.set_orders_updated_at();

CREATE OR REPLACE FUNCTION public.enforce_max_job_attachments()
RETURNS TRIGGER AS $$
DECLARE
  existing_count INTEGER;
BEGIN
  SELECT COUNT(*) INTO existing_count
  FROM public.job_attachments
  WHERE order_id = NEW.order_id;

  IF existing_count >= 6 THEN
    RAISE EXCEPTION 'Maximum of 6 attachments allowed per order (order_id=%)', NEW.order_id
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_max_job_attachments ON public.job_attachments;
CREATE TRIGGER trg_max_job_attachments
  BEFORE INSERT ON public.job_attachments
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_max_job_attachments();

-- ----------------------------------------------------------------------------
-- Indexes for operational, KPI, and AI retrieval queries
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_orders_status ON public.orders(status);
CREATE INDEX IF NOT EXISTS idx_orders_assigned_tech ON public.orders(assigned_technician_id);
CREATE INDEX IF NOT EXISTS idx_orders_completed_at ON public.orders(completed_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON public.orders(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_completions_tech_completed ON public.service_completions(technician_id, completed_at DESC);
CREATE INDEX IF NOT EXISTS idx_attachments_order_id ON public.job_attachments(order_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_order_created ON public.audit_logs(order_id, created_at DESC);

-- ----------------------------------------------------------------------------
-- Row-Level Security (all mutations routed via server-side API with service role)
-- ----------------------------------------------------------------------------
ALTER TABLE public.technicians ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_completions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.job_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- Supabase Storage Bucket: job-attachments
-- ----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'job-attachments',
  'job-attachments',
  TRUE,
  20971520, -- 20 MB per file
  ARRAY[
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/heic',
    'video/mp4',
    'video/quicktime',
    'application/pdf'
  ]
)
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Public read job attachments" ON storage.objects;
CREATE POLICY "Public read job attachments"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'job-attachments');
