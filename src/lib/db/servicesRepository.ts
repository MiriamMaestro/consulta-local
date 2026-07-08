import type { Service } from "../../types/service";
import { getDatabase } from "./database";

type ServiceRow = {
  id: string;
  name: string;
  duration_minutes: number;
  default_price_cents: number;
  is_billable: number;
  invoice_description: string | null;
  is_active: number;
  created_at: string;
  updated_at: string;
};

function mapServiceRow(row: ServiceRow): Service {
  return {
    id: row.id,
    name: row.name,
    durationMinutes: row.duration_minutes,
    defaultPriceCents: row.default_price_cents,
    isBillable: row.is_billable === 1,
    invoiceDescription: row.invoice_description ?? "",
    isActive: row.is_active === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function getServicesFromDb(): Promise<Service[]> {
  const db = await getDatabase();

  const rows = await db.select<ServiceRow[]>(`
    SELECT
      id,
      name,
      duration_minutes,
      default_price_cents,
      is_billable,
      invoice_description,
      is_active,
      created_at,
      updated_at
    FROM services
    ORDER BY name ASC
  `);

  return rows.map(mapServiceRow);
}

export async function createServiceInDb(service: Service): Promise<void> {
  const db = await getDatabase();

  await db.execute(
    `
    INSERT INTO services (
      id,
      name,
      duration_minutes,
      default_price_cents,
      is_billable,
      invoice_description,
      is_active,
      created_at,
      updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    [
      service.id,
      service.name,
      service.durationMinutes,
      service.defaultPriceCents,
      service.isBillable ? 1 : 0,
      service.invoiceDescription,
      service.isActive ? 1 : 0,
      service.createdAt,
      service.updatedAt,
    ]
  );
}

export async function updateServiceInDb(service: Service): Promise<void> {
  const db = await getDatabase();

  await db.execute(
    `
    UPDATE services
    SET
      name = ?,
      duration_minutes = ?,
      default_price_cents = ?,
      is_billable = ?,
      invoice_description = ?,
      is_active = ?,
      updated_at = ?
    WHERE id = ?
    `,
    [
      service.name,
      service.durationMinutes,
      service.defaultPriceCents,
      service.isBillable ? 1 : 0,
      service.invoiceDescription,
      service.isActive ? 1 : 0,
      service.updatedAt,
      service.id,
    ]
  );
}

export async function deleteServiceFromDb(serviceId: string): Promise<void> {
  const db = await getDatabase();

  await db.execute(
    `
    DELETE FROM services
    WHERE id = ?
    `,
    [serviceId]
  );
}
