import { describe, expect, it } from "vitest";
import {
  isValidStatusTransition,
  validateStatusTransition,
} from "@/lib/workflow";

describe("workflow state machine and role guards", () => {
  it("allows valid forward workflow transitions", () => {
    expect(isValidStatusTransition("New", "Assigned")).toBe(true);
    expect(isValidStatusTransition("Assigned", "In Progress")).toBe(true);
    expect(isValidStatusTransition("In Progress", "Job Done")).toBe(true);
    expect(isValidStatusTransition("Job Done", "Reviewed")).toBe(true);
    expect(isValidStatusTransition("Reviewed", "Closed")).toBe(true);
  });

  it("rejects skipped or backward transitions", () => {
    expect(isValidStatusTransition("New", "In Progress")).toBe(false);
    expect(isValidStatusTransition("Assigned", "Job Done")).toBe(false);
    expect(isValidStatusTransition("Job Done", "In Progress")).toBe(false);
    expect(isValidStatusTransition("Closed", "Reviewed")).toBe(false);
  });

  it("restricts New -> Assigned strictly to Admin", () => {
    const ok = validateStatusTransition({
      fromStatus: "New",
      toStatus: "Assigned",
      actor: { role: "Admin", name: "Admin Desk" },
      assignedTechnicianId: "tech-1",
    });
    expect(ok.allowed).toBe(true);

    const denied = validateStatusTransition({
      fromStatus: "New",
      toStatus: "Assigned",
      actor: { role: "Technician", name: "Ali", technicianId: "tech-1" },
      assignedTechnicianId: "tech-1",
    });
    expect(denied.allowed).toBe(false);
    expect(denied.reason).toContain("Only Admin");
  });

  it("restricts field progress and Job Done strictly to the assigned Technician", () => {
    const allowedStart = validateStatusTransition({
      fromStatus: "Assigned",
      toStatus: "In Progress",
      actor: { role: "Technician", name: "Ali", technicianId: "tech-ali" },
      assignedTechnicianId: "tech-ali",
    });
    expect(allowedStart.allowed).toBe(true);

    const wrongTech = validateStatusTransition({
      fromStatus: "In Progress",
      toStatus: "Job Done",
      actor: { role: "Technician", name: "John", technicianId: "tech-john" },
      assignedTechnicianId: "tech-ali",
    });
    expect(wrongTech.allowed).toBe(false);
    expect(wrongTech.reason).toContain("assigned to this order");

    const adminBlocked = validateStatusTransition({
      fromStatus: "In Progress",
      toStatus: "Job Done",
      actor: { role: "Admin", name: "Admin Desk" },
      assignedTechnicianId: "tech-ali",
    });
    expect(adminBlocked.allowed).toBe(false);
  });

  it("restricts Reviewed and Closed strictly to Manager", () => {
    const reviewOk = validateStatusTransition({
      fromStatus: "Job Done",
      toStatus: "Reviewed",
      actor: { role: "Manager", name: "Ops Manager" },
      assignedTechnicianId: "tech-ali",
    });
    expect(reviewOk.allowed).toBe(true);

    const closeOk = validateStatusTransition({
      fromStatus: "Reviewed",
      toStatus: "Closed",
      actor: { role: "Manager", name: "Ops Manager" },
      assignedTechnicianId: "tech-ali",
    });
    expect(closeOk.allowed).toBe(true);

    const techDenied = validateStatusTransition({
      fromStatus: "Job Done",
      toStatus: "Reviewed",
      actor: { role: "Technician", name: "Ali", technicianId: "tech-ali" },
      assignedTechnicianId: "tech-ali",
    });
    expect(techDenied.allowed).toBe(false);
    expect(techDenied.reason).toContain("Only Manager");
  });
});
