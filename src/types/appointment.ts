export type AppointmentStatus =
  | "scheduled"
  | "completed"
  | "cancelled"
  | "no_show";

export type BillingStatus =
  | "not_billable"
  | "pending"
  | "invoiced"
  | "paid";

export type SyncStatus =
  | "not_synced"
  | "synced"
  | "sync_error";

export type Appointment = {
  id: string;
  patientId: string;
  serviceId: string;
  startAt: string;
  endAt: string;
  status: AppointmentStatus;
  billingStatus: BillingStatus;
  priceCents: number;
  invoiceId?: string;
  googleCalendarId?: string;
  googleEventId?: string;
  videoCallUrl?: string;
  syncStatus: SyncStatus;
  lastSyncedAt?: string;
  adminNotes?: string;
  createdAt: string;
  updatedAt: string;
};
