import { NextResponse } from "next/server";

export const SIMULATED_HEADERS = {
  "X-Star-Data-Source": "simulated",
} as const;

export const UNIMPLEMENTED_INCIDENT_CAPABILITIES = new Set([
  "probe-production",
  "process-alert",
  "auto-rollback",
]);

const MAX_SIMULATED_INCIDENTS = 200;

export type SimulatedIncidentRecord = Record<string, unknown> & {
  id: string;
  simulated: true;
};

// Clean initial state: do not seed with hardcoded MOCK_INCIDENTS.
const incidentStore: SimulatedIncidentRecord[] = [];

export function listSimulatedIncidents(): SimulatedIncidentRecord[] {
  return incidentStore;
}

export function findSimulatedIncident(id: string): SimulatedIncidentRecord | undefined {
  return incidentStore.find((item) => item.id === id);
}

export function appendSimulatedIncident(record: SimulatedIncidentRecord): void {
  const existingIndex = incidentStore.findIndex((item) => item.id === record.id);
  if (existingIndex >= 0) {
    incidentStore[existingIndex] = record;
    return;
  }
  incidentStore.unshift(record);
  if (incidentStore.length > MAX_SIMULATED_INCIDENTS) {
    incidentStore.length = MAX_SIMULATED_INCIDENTS;
  }
}

export function notImplementedCapability(capability: string) {
  return NextResponse.json(
    {
      error: "Capability not implemented (REQ-OPS-003)",
      capability,
    },
    { status: 404, headers: SIMULATED_HEADERS },
  );
}
