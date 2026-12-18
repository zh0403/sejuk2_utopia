import { Type, type FunctionDeclaration } from "@google/genai";
import { ORDER_STATUSES } from "@/lib/types";

/**
 * Gemini function-calling interface contract.
 * Maps natural-language manager intents to the 5 deterministic functions in src/lib/ops-queries.ts.
 */
export const AI_TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: "get_technician_completed_jobs",
    description:
      "Retrieve the list of completed service jobs (Job Done, Reviewed, or Closed) for a specific technician within a time range in Asia/Kuala_Lumpur (UTC+8).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        technician_name: {
          type: Type.STRING,
          description: "Technician name (e.g. Ali, John, Bala, Yusoff).",
        },
        time_range: {
          type: Type.STRING,
          description:
            "Time window in MYT: 'today', 'this_week', 'last_week', or 'all_time'.",
          enum: ["today", "this_week", "last_week", "all_time"],
        },
      },
      required: ["technician_name", "time_range"],
    },
  },
  {
    name: "get_technician_leaderboard",
    description:
      "Get ranked technician performance metrics (jobs completed, total revenue RM, postponed count, team average) for a time range. Useful for finding top performers or overloaded technicians.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        time_range: {
          type: Type.STRING,
          description:
            "Time window in MYT: 'today', 'this_week', 'last_week', or 'all_time'.",
          enum: ["today", "this_week", "last_week", "all_time"],
        },
      },
      required: ["time_range"],
    },
  },
  {
    name: "get_daily_summary",
    description:
      "Get a summary of service jobs completed on a specific date in Asia/Kuala_Lumpur (UTC+8), including total count, revenue, and order breakdown. Defaults to today if date_myt is omitted.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        date_myt: {
          type: Type.STRING,
          description: "Optional date in YYYY-MM-DD (MYT). Omit for today.",
        },
      },
    },
  },
  {
    name: "get_flagged_orders",
    description:
      "Retrieve completed orders flagged by the AI Workflow Supervisor for anomalies: final amount exceeding quoted price by >25% (HIGH_EXTRA_CHARGES) or 0 photos uploaded (MISSING_PHOTOS).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        flag_type: {
          type: Type.STRING,
          description:
            "Filter by flag type: 'all', 'HIGH_EXTRA_CHARGES', or 'MISSING_PHOTOS'.",
          enum: ["all", "HIGH_EXTRA_CHARGES", "MISSING_PHOTOS"],
        },
      },
    },
  },
  {
    name: "get_orders_by_status",
    description:
      "Retrieve operational orders filtered by workflow status (New, Assigned, In Progress, Job Done, Reviewed, Closed) and optionally only postponed/rescheduled orders.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        status: {
          type: Type.STRING,
          description: "Workflow status to filter by.",
          enum: [...ORDER_STATUSES],
        },
        postponed_only: {
          type: Type.BOOLEAN,
          description: "If true, return only postponed/rescheduled orders.",
        },
      },
      required: ["status"],
    },
  },
];
