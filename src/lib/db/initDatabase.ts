import { getDatabase } from "./database";

async function addColumnIfMissing(
  tableName: string,
  columnName: string,
  columnDefinition: string
) {
  const db = await getDatabase();

  const columns = await db.select<Array<{ name: string }>>(
    `PRAGMA table_info(${tableName})`
  );

  const exists = columns.some((column) => column.name === columnName);

  if (!exists) {
    await db.execute(
      `ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${columnDefinition}`
    );
  }
}

export async function initDatabase() {
  const db = await getDatabase();

  await db.execute(`
    CREATE TABLE IF NOT EXISTS patients (
      id TEXT PRIMARY KEY,
      full_name TEXT NOT NULL,
      phone TEXT,
      email TEXT,
      video_call_url TEXT,
      tax_id TEXT,
      billing_address TEXT,
      admin_notes TEXT,
      is_active INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS services (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      duration_minutes INTEGER NOT NULL,
      default_price_cents INTEGER NOT NULL,
      is_billable INTEGER NOT NULL,
      invoice_description TEXT,
      is_active INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS appointments (
      id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL,
      service_id TEXT NOT NULL,
      start_at TEXT NOT NULL,
      end_at TEXT NOT NULL,
      status TEXT NOT NULL,
      billing_status TEXT NOT NULL,
      price_cents INTEGER NOT NULL,
      invoice_id TEXT,
      google_calendar_id TEXT,
      google_event_id TEXT,
      video_call_url TEXT,
      sync_status TEXT NOT NULL,
      last_synced_at TEXT,
      admin_notes TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS invoices (
      id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL,
      invoice_number TEXT NOT NULL,
      issue_date TEXT NOT NULL,
      period_start TEXT NOT NULL,
      period_end TEXT NOT NULL,
      status TEXT NOT NULL,
      subtotal_cents INTEGER NOT NULL,
      tax_cents INTEGER NOT NULL,
      total_cents INTEGER NOT NULL,
      payment_method TEXT,
      paid_at TEXT,
      pdf_path TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS invoice_items (
      id TEXT PRIMARY KEY,
      invoice_id TEXT NOT NULL,
      appointment_id TEXT NOT NULL,
      description TEXT NOT NULL,
      service_date TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      unit_price_cents INTEGER NOT NULL,
      total_cents INTEGER NOT NULL
    );
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS business_settings (
      id TEXT PRIMARY KEY,
      business_name TEXT NOT NULL,
      tax_id TEXT,
      billing_address TEXT,
      email TEXT,
      phone TEXT,
      payment_method TEXT,
      invoice_series TEXT NOT NULL,
      next_invoice_number INTEGER NOT NULL,
      invoice_footer_text TEXT,
      updated_at TEXT NOT NULL
    );
  `);

  await addColumnIfMissing("invoices", "payment_method", "TEXT");
  await addColumnIfMissing("invoices", "paid_at", "TEXT");
  await addColumnIfMissing("invoices", "pdf_path", "TEXT");

  await addColumnIfMissing("appointments", "invoice_id", "TEXT");
  await addColumnIfMissing("appointments", "google_calendar_id", "TEXT");
  await addColumnIfMissing("appointments", "google_event_id", "TEXT");
  await addColumnIfMissing("appointments", "video_call_url", "TEXT");
  await addColumnIfMissing("appointments", "last_synced_at", "TEXT");
  await addColumnIfMissing("appointments", "admin_notes", "TEXT");

  await addColumnIfMissing("patients", "video_call_url", "TEXT");

  await addColumnIfMissing("business_settings", "tax_id", "TEXT");
  await addColumnIfMissing("business_settings", "billing_address", "TEXT");
  await addColumnIfMissing("business_settings", "email", "TEXT");
  await addColumnIfMissing("business_settings", "phone", "TEXT");
  await addColumnIfMissing("business_settings", "payment_method", "TEXT");
  await addColumnIfMissing("business_settings", "invoice_footer_text", "TEXT");
}
