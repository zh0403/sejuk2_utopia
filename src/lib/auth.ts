import { NextResponse } from "next/server";
import { ROLES, type ActorContext, type Role } from "./types";

export function parseActorFromRequest(request: Request): ActorContext | null {
  const rawRole = request.headers.get("x-actor-role")?.trim();
  if (!rawRole || !(ROLES as readonly string[]).includes(rawRole)) {
    return null;
  }

  const role = rawRole as Role;
  const rawName = request.headers.get("x-actor-name")?.trim();
  const technicianId = request.headers.get("x-technician-id")?.trim() || null;

  const defaultNames: Record<Role, string> = {
    Admin: "Admin Desk",
    Technician: "Field Technician",
    Manager: "Ops Manager",
  };

  return {
    role,
    name: rawName || defaultNames[role],
    technicianId,
  };
}

export function requireActor(
  request: Request,
  allowedRoles?: readonly Role[]
): { actor: ActorContext; error?: never } | { actor?: never; error: NextResponse } {
  const actor = parseActorFromRequest(request);
  if (!actor) {
    return {
      error: NextResponse.json(
        {
          error:
            "Missing or invalid x-actor-role header. Select a role in the Role Switcher.",
        },
        { status: 401 }
      ),
    };
  }

  if (allowedRoles && !allowedRoles.includes(actor.role)) {
    return {
      error: NextResponse.json(
        {
          error: `Forbidden: role "${actor.role}" is not permitted for this action. Required: ${allowedRoles.join(" or ")}.`,
        },
        { status: 403 }
      ),
    };
  }

  if (actor.role === "Technician" && !actor.technicianId) {
    return {
      error: NextResponse.json(
        {
          error:
            "Missing x-technician-id header for Technician role. Select an active technician.",
        },
        { status: 400 }
      ),
    };
  }

  return { actor };
}
