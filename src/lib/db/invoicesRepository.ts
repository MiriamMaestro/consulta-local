import type { Invoice, InvoiceItem } from "../../types/invoice";
import { getDatabase } from "./database";

type InvoiceRow = {
  id: string;
  patient_id: string;
  invoice_number: string;
  issue_date: string;
  period_start: string;
  period_end: string;
  status: Invoice["status"];
  subtotal_cents: number;
  tax_cents: number;
  total_cents: number;
  payment_method: string | null;
  paid_at: string | null;
  pdf_path: string | null;
  created_at: string;
  updated_at: string;
};

type InvoiceItemRow = {
  id: string;
  invoice_id: string;
  appointment_id: string;
  description: string;
  service_date: string;
  quantity: number;
  unit_price_cents: number;
  total_cents: number;
};

function mapInvoiceRow(row: InvoiceRow): Invoice {
  return {
    id: row.id,
    patientId: row.patient_id,
    invoiceNumber: row.invoice_number,
    issueDate: row.issue_date,
    periodStart: row.period_start,
    periodEnd: row.period_end,
    status: row.status,
    subtotalCents: row.subtotal_cents,
    taxCents: row.tax_cents,
    totalCents: row.total_cents,
    paymentMethod: row.payment_method ?? "",
    paidAt: row.paid_at ?? undefined,
    pdfPath: row.pdf_path ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapInvoiceItemRow(row: InvoiceItemRow): InvoiceItem {
  return {
    id: row.id,
    invoiceId: row.invoice_id,
    appointmentId: row.appointment_id,
    description: row.description,
    serviceDate: row.service_date,
    quantity: row.quantity,
    unitPriceCents: row.unit_price_cents,
    totalCents: row.total_cents,
  };
}

export async function getInvoicesFromDb(): Promise<Invoice[]> {
  const db = await getDatabase();

  const rows = await db.select<InvoiceRow[]>(`
    SELECT
      id,
      patient_id,
      invoice_number,
      issue_date,
      period_start,
      period_end,
      status,
      subtotal_cents,
      tax_cents,
      total_cents,
      payment_method,
      paid_at,
      pdf_path,
      created_at,
      updated_at
    FROM invoices
    ORDER BY issue_date DESC
  `);

  return rows.map(mapInvoiceRow);
}

export async function getInvoiceItemsFromDb(): Promise<InvoiceItem[]> {
  const db = await getDatabase();

  const rows = await db.select<InvoiceItemRow[]>(`
    SELECT
      id,
      invoice_id,
      appointment_id,
      description,
      service_date,
      quantity,
      unit_price_cents,
      total_cents
    FROM invoice_items
    ORDER BY service_date ASC
  `);

  return rows.map(mapInvoiceItemRow);
}

export async function createInvoiceWithItemsInDb(
  invoice: Invoice,
  items: InvoiceItem[]
): Promise<void> {
  const db = await getDatabase();

  await db.execute(
    `
    INSERT INTO invoices (
      id,
      patient_id,
      invoice_number,
      issue_date,
      period_start,
      period_end,
      status,
      subtotal_cents,
      tax_cents,
      total_cents,
      payment_method,
      paid_at,
      pdf_path,
      created_at,
      updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    [
      invoice.id,
      invoice.patientId,
      invoice.invoiceNumber,
      invoice.issueDate,
      invoice.periodStart,
      invoice.periodEnd,
      invoice.status,
      invoice.subtotalCents,
      invoice.taxCents,
      invoice.totalCents,
      invoice.paymentMethod ?? "",
      invoice.paidAt ?? null,
      invoice.pdfPath ?? null,
      invoice.createdAt,
      invoice.updatedAt,
    ]
  );

  for (const item of items) {
    await db.execute(
      `
      INSERT INTO invoice_items (
        id,
        invoice_id,
        appointment_id,
        description,
        service_date,
        quantity,
        unit_price_cents,
        total_cents
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `,
      [
        item.id,
        item.invoiceId,
        item.appointmentId,
        item.description,
        item.serviceDate,
        item.quantity,
        item.unitPriceCents,
        item.totalCents,
      ]
    );
  }
}

export async function markInvoiceAsPaidInDb(
  invoiceId: string,
  paidAt: string
): Promise<void> {
  const db = await getDatabase();

  await db.execute(
    `
    UPDATE invoices
    SET
      status = ?,
      paid_at = ?,
      updated_at = ?
    WHERE id = ?
    `,
    ["paid", paidAt, paidAt, invoiceId]
  );
}

export async function updateInvoicePdfPathInDb(
  invoiceId: string,
  pdfPath: string,
  updatedAt: string
): Promise<void> {
  const db = await getDatabase();

  await db.execute(
    `
    UPDATE invoices
    SET
      pdf_path = ?,
      updated_at = ?
    WHERE id = ?
    `,
    [pdfPath, updatedAt, invoiceId]
  );
}