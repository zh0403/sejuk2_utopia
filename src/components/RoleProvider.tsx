"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { Role, Technician } from "@/lib/types";

interface RoleContextValue {
  role: Role;
  setRole: (role: Role) => void;
  technicians: Technician[];
  activeTechnician: Technician | null;
  setActiveTechnicianId: (id: string) => void;
  loadingTechnicians: boolean;
  actorName: string;
  getActorHeaders: () => Record<string, string>;
}

const RoleContext = createContext<RoleContextValue | null>(null);

const STORAGE_ROLE_KEY = "sejuk2_actor_role";
const STORAGE_TECH_KEY = "sejuk2_actor_tech_id";

export function RoleProvider({ children }: { children: React.ReactNode }) {
  const [role, setRoleState] = useState<Role>("Admin");
  const [technicians, setTechnicians] = useState<Technician[]>([]);
  const [activeTechnicianId, setActiveTechnicianIdState] = useState<string>("");
  const [loadingTechnicians, setLoadingTechnicians] = useState(true);

  useEffect(() => {
    const savedRole = window.localStorage.getItem(STORAGE_ROLE_KEY) as Role | null;
    if (savedRole === "Admin" || savedRole === "Technician" || savedRole === "Manager") {
      setRoleState(savedRole);
    }
    const savedTech = window.localStorage.getItem(STORAGE_TECH_KEY);
    if (savedTech) {
      setActiveTechnicianIdState(savedTech);
    }

    fetch("/api/technicians")
      .then((res) => res.json())
      .then((data) => {
        const list: Technician[] = data.technicians ?? [];
        setTechnicians(list);
        setActiveTechnicianIdState((prev) => {
          if (prev && list.some((t) => t.id === prev)) return prev;
          const ali = list.find((t) => t.name === "Ali") ?? list[0];
          return ali?.id ?? "";
        });
      })
      .catch((err) => {
        console.error("Failed loading technicians:", err);
      })
      .finally(() => setLoadingTechnicians(false));
  }, []);

  const setRole = useCallback((nextRole: Role) => {
    setRoleState(nextRole);
    window.localStorage.setItem(STORAGE_ROLE_KEY, nextRole);
  }, []);

  const setActiveTechnicianId = useCallback((id: string) => {
    setActiveTechnicianIdState(id);
    window.localStorage.setItem(STORAGE_TECH_KEY, id);
  }, []);

  const activeTechnician = useMemo(
    () => technicians.find((t) => t.id === activeTechnicianId) ?? technicians[0] ?? null,
    [technicians, activeTechnicianId]
  );

  const actorName = useMemo(() => {
    if (role === "Admin") return "Admin Desk";
    if (role === "Manager") return "Ops Manager";
    return activeTechnician?.name ?? "Technician";
  }, [role, activeTechnician]);

  const getActorHeaders = useCallback((): Record<string, string> => {
    const headers: Record<string, string> = {
      "x-actor-role": role,
      "x-actor-name": actorName,
    };
    if (role === "Technician" && activeTechnician?.id) {
      headers["x-technician-id"] = activeTechnician.id;
    }
    return headers;
  }, [role, actorName, activeTechnician]);

  const value = useMemo<RoleContextValue>(
    () => ({
      role,
      setRole,
      technicians,
      activeTechnician,
      setActiveTechnicianId,
      loadingTechnicians,
      actorName,
      getActorHeaders,
    }),
    [
      role,
      setRole,
      technicians,
      activeTechnician,
      setActiveTechnicianId,
      loadingTechnicians,
      actorName,
      getActorHeaders,
    ]
  );

  return <RoleContext.Provider value={value}>{children}</RoleContext.Provider>;
}

export function useRole(): RoleContextValue {
  const ctx = useContext(RoleContext);
  if (!ctx) {
    throw new Error("useRole must be used within RoleProvider");
  }
  return ctx;
}
