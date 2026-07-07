import type { BusinessSettings } from "../../types/businessSettings";
import { getDatabase } from "./database";

type BusinessSettingsRow = {
  id: string;
  business_name: string;
  tax_id: string;
  billing_address: string;
  email: string;
  phone: string;
  payment_method: string;
  invoice_series: string;
  next_invoice_number: number;
  invoice_footer_text: string;
  updated_at: string;
};

function mapBusinessSettingsRow(row: BusinessSettingsRow): BusinessSettings {
  return {
    businessName: row.business_name,
    taxId: row.tax_id,
    billingAddress: row.billing_address,
    email: row.email,
    phone: row.phone,
    paymentMethod: row.payment_method,
    invoiceSeries: row.invoice_series,
    nextInvoiceNumber: row.next_invoice_number,
    invoiceFooterText: row.invoice_footer_text,
  };
}

export async function getBusinessSettingsFromDb(): Promise<BusinessSettings | null> {
  const db = await getDatabase();

  const rows = await db.select<BusinessSettingsRow[]>(`
    SELECT
      id,
      business_name,
      tax_id,
      billing_address,
      email,
      phone,
      payment_method,
      invoice_series,
      next_invoice_number,
      invoice_footer_text,
      updated_at
    FROM business_settings
    WHERE id = 'main'
    LIMIT 1
  `);

  if (rows.length === 0) {
    return null;
  }

  return mapBusinessSettingsRow(rows[0]);
}

export async function saveBusinessSettingsToDb(
  settings: BusinessSettings
): Promise<void> {
  const db = await getDatabase();

  const now = new Date().toISOString();

  await db.execute(
    `
    INSERT INTO business_settings (
      id,
      business_name,
      tax_id,
      billing_address,
      email,
      phone,
      payment_method,
      invoice_series,
      next_invoice_number,
      invoice_footer_text,
      updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      business_name = excluded.business_name,
      tax_id = excluded.tax_id,
      billing_address = excluded.billing_address,
      email = excluded.email,
      phone = excluded.phone,
      payment_method = excluded.payment_method,
      invoice_series = excluded.invoice_series,
      next_invoice_number = excluded.next_invoice_number,
      invoice_footer_text = excluded.invoice_footer_text,
      updated_at = excluded.updated_at
    `,
    [
      "main",
      settings.businessName,
      settings.taxId,
      settings.billingAddress,
      settings.email,
      settings.phone,
      settings.paymentMethod,
      settings.invoiceSeries,
      settings.nextInvoiceNumber,
      settings.invoiceFooterText,
      now,
    ]
  );
}   