import type { Patient } from "../../types/patient";
import { getDatabase } from "./database";

type PatientRow = {
  id: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  video_call_url: string | null;
  tax_id: string | null;
  billing_address: string | null;
  admin_notes: string | null;
  is_active: number;
  created_at: string;
  updated_at: string;
};

function mapPatientRow(row: PatientRow): Patient {
  return {
    id: row.id,
    fullName: row.full_name,
    phone: row.phone ?? "",
    email: row.email ?? "",
    videoCallUrl: row.video_call_url ?? "",
    taxId: row.tax_id ?? "",
    billingAddress: row.billing_address ?? "",
    adminNotes: row.admin_notes ?? "",
    isActive: row.is_active === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function getPatientsFromDb(): Promise<Patient[]> {
  const db = await getDatabase();

  const rows = await db.select<PatientRow[]>(`
    SELECT
      id,
      full_name,
      phone,
      email,
      video_call_url,
      tax_id,
      billing_address,
      admin_notes,
      is_active,
      created_at,
      updated_at
    FROM patients
    ORDER BY full_name ASC
  `);

  return rows.map(mapPatientRow);
}

export async function createPatientInDb(patient: Patient): Promise<void> {
  const db = await getDatabase();

  await db.execute(
    `
    INSERT INTO patients (
      id,
      full_name,
      phone,
      email,
      video_call_url,
      tax_id,
      billing_address,
      admin_notes,
      is_active,
      created_at,
      updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    [
      patient.id,
      patient.fullName,
      patient.phone ?? "",
      patient.email ?? "",
      patient.videoCallUrl ?? "",
      patient.taxId ?? "",
      patient.billingAddress ?? "",
      patient.adminNotes ?? "",
      patient.isActive ? 1 : 0,
      patient.createdAt,
      patient.updatedAt,
    ]
  );
}

export async function updatePatientInDb(patient: Patient): Promise<void> {
  const db = await getDatabase();

  await db.execute(
    `
    UPDATE patients
    SET
      full_name = ?,
      phone = ?,
      email = ?,
      video_call_url = ?,
      tax_id = ?,
      billing_address = ?,
      admin_notes = ?,
      is_active = ?,
      updated_at = ?
    WHERE id = ?
    `,
    [
      patient.fullName,
      patient.phone ?? "",
      patient.email ?? "",
      patient.videoCallUrl ?? "",
      patient.taxId ?? "",
      patient.billingAddress ?? "",
      patient.adminNotes ?? "",
      patient.isActive ? 1 : 0,
      patient.updatedAt,
      patient.id,
    ]
  );
}

export async function deletePatientFromDb(patientId: string): Promise<void> {
  const db = await getDatabase();

  await db.execute(
    `
    DELETE FROM patients
    WHERE id = ?
    `,
    [patientId]
  );
}
