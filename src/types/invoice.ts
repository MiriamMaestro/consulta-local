export type InvoiceStatus = "draft" | "issued" | "paid" | "void";

export type Invoice = {
  id: string;
  patientId: string;
  invoiceNumber: string;
  issueDate: string;
  periodStart: string;
  periodEnd: string;
  status: InvoiceStatus;
  subtotalCents: number;
  taxCents: number;
  totalCents: number;
  paymentMethod?: string;
  paidAt?: string;
  pdfPath?: string;
  createdAt: string;
  updatedAt: string;
};

export type InvoiceItem = {
  id: string;
  invoiceId: string;
  appointmentId: string;
  description: string;
  serviceDate: string;
  quantity: number;
  unitPriceCents: number;
  totalCents: number;
};