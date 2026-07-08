import type {
  Appointment,
  AppointmentStatus,
  BillingStatus,
  SyncStatus,
} from "../../types/appointment";
import { getDatabase } from "./database";

type AppointmentRow = {
  id: string;
  patient_id: string;
  service_id: string;
  start_at: string;
  end_at: string;
  status: AppointmentStatus;
  billing_status: BillingStatus;
  price_cents: number;
  invoice_id: string | null;
  google_calendar_id: string | null;
  google_event_id: string | null;
  video_call_url: string | null;
  sync_status: SyncStatus;
  last_synced_at: string | null;
  admin_notes: string | null;
  created_at: string;
  updated_at: string;
};

function mapAppointmentRow(row: AppointmentRow): Appointment {
  return {
    id: row.id,
    patientId: row.patient_id,
    serviceId: row.service_id,
    startAt: row.start_at,
    endAt: row.end_at,
    status: row.status,
    billingStatus: row.billing_status,
    priceCents: row.price_cents,
    invoiceId: row.invoice_id ?? undefined,
    googleCalendarId: row.google_calendar_id ?? undefined,
    googleEventId: row.google_event_id ?? undefined,
    videoCallUrl: row.video_call_url ?? "",
    syncStatus: row.sync_status,
    lastSyncedAt: row.last_synced_at ?? undefined,
    adminNotes: row.admin_notes ?? "",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function getAppointmentsFromDb(): Promise<Appointment[]> {
  const db = await getDatabase();

  const rows = await db.select<AppointmentRow[]>(`
    SELECT
      id,
      patient_id,
      service_id,
      start_at,
      end_at,
      status,
      billing_status,
      price_cents,
      invoice_id,
      google_calendar_id,
      google_event_id,
      video_call_url,
      sync_status,
      last_synced_at,
      admin_notes,
      created_at,
      updated_at
    FROM appointments
    ORDER BY start_at DESC
  `);

  return rows.map(mapAppointmentRow);
}

export async function createAppointmentInDb(
  appointment: Appointment
): Promise<void> {
  const db = await getDatabase();

  await db.execute(
    `
    INSERT INTO appointments (
      id,
      patient_id,
      service_id,
      start_at,
      end_at,
      status,
      billing_status,
      price_cents,
      invoice_id,
      google_calendar_id,
      google_event_id,
      video_call_url,
      sync_status,
      last_synced_at,
      admin_notes,
      created_at,
      updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    [
      appointment.id,
      appointment.patientId,
      appointment.serviceId,
      appointment.startAt,
      appointment.endAt,
      appointment.status,
      appointment.billingStatus,
      appointment.priceCents,
      appointment.invoiceId ?? null,
      appointment.googleCalendarId ?? null,
      appointment.googleEventId ?? null,
      appointment.videoCallUrl ?? "",
      appointment.syncStatus,
      appointment.lastSyncedAt ?? null,
      appointment.adminNotes ?? "",
      appointment.createdAt,
      appointment.updatedAt,
    ]
  );
}

export async function updateAppointmentInDb(
  appointment: Appointment
): Promise<void> {
  const db = await getDatabase();

  await db.execute(
    `
    UPDATE appointments
    SET
      patient_id = ?,
      service_id = ?,
      start_at = ?,
      end_at = ?,
      status = ?,
      billing_status = ?,
      price_cents = ?,
      invoice_id = ?,
      google_calendar_id = ?,
      google_event_id = ?,
      video_call_url = ?,
      sync_status = ?,
      last_synced_at = ?,
      admin_notes = ?,
      updated_at = ?
    WHERE id = ?
    `,
    [
      appointment.patientId,
      appointment.serviceId,
      appointment.startAt,
      appointment.endAt,
      appointment.status,
      appointment.billingStatus,
      appointment.priceCents,
      appointment.invoiceId ?? null,
      appointment.googleCalendarId ?? null,
      appointment.googleEventId ?? null,
      appointment.videoCallUrl ?? "",
      appointment.syncStatus,
      appointment.lastSyncedAt ?? null,
      appointment.adminNotes ?? "",
      appointment.updatedAt,
      appointment.id,
    ]
  );
}

export async function deleteAppointmentFromDb(
  appointmentId: string
): Promise<void> {
  const db = await getDatabase();

  await db.execute(
    `
    DELETE FROM appointments
    WHERE id = ?
    `,
    [appointmentId]
  );
}

export async function updateAppointmentsInvoiceInDb(
  appointmentIds: string[],
  invoiceId: string,
  updatedAt: string
): Promise<void> {
  const db = await getDatabase();

  for (const appointmentId of appointmentIds) {
    await db.execute(
      `
      UPDATE appointments
      SET
        billing_status = ?,
        invoice_id = ?,
        updated_at = ?
      WHERE id = ?
      `,
      ["invoiced", invoiceId, updatedAt, appointmentId]
    );
  }
}

export async function markAppointmentsAsPaidByInvoiceIdInDb(
  invoiceId: string,
  updatedAt: string
): Promise<void> {
  const db = await getDatabase();

  await db.execute(
    `
    UPDATE appointments
    SET
      billing_status = ?,
      updated_at = ?
    WHERE invoice_id = ?
    `,
    ["paid", updatedAt, invoiceId]
  );
}
