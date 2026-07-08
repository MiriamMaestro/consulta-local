import { getDatabase } from "./database";

export async function resetAllDataInDb(): Promise<void> {
  const db = await getDatabase();

  await db.execute("DELETE FROM invoice_items");
  await db.execute("DELETE FROM invoices");
  await db.execute("DELETE FROM appointments");
  await db.execute("DELETE FROM services");
  await db.execute("DELETE FROM patients");
  await db.execute("DELETE FROM business_settings");
}
