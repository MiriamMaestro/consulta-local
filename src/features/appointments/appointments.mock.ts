import type { Appointment } from "../../types/appointment";

const today = new Date();

function createDateTime(hour: number, minute: number) {
  const date = new Date(today);
  date.setHours(hour, minute, 0, 0);
  return date.toISOString();
}

export const mockAppointments: Appointment[] = [
  {
    id: "1",
    patientId: "1",
    serviceId: "1",
    startAt: createDateTime(10, 0),
    endAt: createDateTime(10, 50),
    status: "scheduled",
    billingStatus: "not_billable",
    priceCents: 5000,
    syncStatus: "not_synced",
    adminNotes: "",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: "2",
    patientId: "2",
    serviceId: "2",
    startAt: createDateTime(12, 0),
    endAt: createDateTime(13, 15),
    status: "completed",
    billingStatus: "pending",
    priceCents: 6000,
    syncStatus: "not_synced",
    adminNotes: "",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
];