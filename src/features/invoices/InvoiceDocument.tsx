import type { BusinessSettings } from "../../types/businessSettings";
import type { Invoice, InvoiceItem } from "../../types/invoice";
import type { Patient } from "../../types/patient";

type InvoiceDocumentProps = {
  invoice: Invoice;
  items: InvoiceItem[];
  patients: Patient[];
  businessSettings: BusinessSettings;
};

function formatEuros(cents: number) {
  return new Intl.NumberFormat("es-ES", {
    style: "currency",
    currency: "EUR",
  }).format(cents / 100);
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("es-ES", {
    dateStyle: "short",
  }).format(new Date(value));
}

function getInvoiceStatusLabel(status: Invoice["status"]) {
  const labels: Record<Invoice["status"], string> = {
    draft: "Borrador",
    issued: "Emitida",
    paid: "Pagada",
    void: "Anulada",
  };

  return labels[status];
}

export function InvoiceDocument({
  invoice,
  items,
  patients,
  businessSettings,
}: InvoiceDocumentProps) {
  const patient = patients.find((item) => item.id === invoice.patientId);

  return (
    <div className="invoice-document">
      <div className="invoice-document-top">
        <div>
          <h2>FACTURA</h2>
          <p className="invoice-muted">{businessSettings.businessName}</p>
        </div>

        <div className="invoice-number-box">
          <span>Número</span>
          <strong>{invoice.invoiceNumber}</strong>
        </div>
      </div>

      <div className="invoice-meta-grid">
        <div>
          <span>Fecha de emisión</span>
          <strong>{formatDate(invoice.issueDate)}</strong>
        </div>

        <div>
          <span>Periodo facturado</span>
          <strong>
            {formatDate(invoice.periodStart)} – {formatDate(invoice.periodEnd)}
          </strong>
        </div>

        <div>
          <span>Estado</span>
          <strong>{getInvoiceStatusLabel(invoice.status)}</strong>
        </div>
      </div>

      <div className="invoice-parties">
        <div>
          <h3>Emisor</h3>
          <p>{businessSettings.businessName}</p>
          {businessSettings.taxId && <p>NIF: {businessSettings.taxId}</p>}
          {businessSettings.billingAddress && (
            <p>{businessSettings.billingAddress}</p>
          )}
          {businessSettings.email && <p>{businessSettings.email}</p>}
          {businessSettings.phone && <p>{businessSettings.phone}</p>}
        </div>

        <div>
          <h3>Cliente</h3>
          {patient ? (
            <>
              <p>{patient.fullName}</p>
              {patient.taxId && <p>NIF: {patient.taxId}</p>}
              {patient.billingAddress && <p>{patient.billingAddress}</p>}
              {patient.email && <p>{patient.email}</p>}
            </>
          ) : (
            <p>Paciente no encontrado</p>
          )}
        </div>
      </div>

      <div className="invoice-table">
        <div className="invoice-table-header">
          <span>Concepto</span>
          <span>Fecha</span>
          <span>Precio unit.</span>
          <span>Cant.</span>
          <span>Total</span>
        </div>

        {items.map((item) => (
          <div className="invoice-table-row" key={item.id}>
            <span>{item.description}</span>
            <span>{formatDate(item.serviceDate)}</span>
            <span>{formatEuros(item.unitPriceCents)}</span>
            <span>{item.quantity}</span>
            <span>{formatEuros(item.totalCents)}</span>
          </div>
        ))}
      </div>

      <div className="invoice-summary">
        <div>
          <span>Subtotal</span>
          <strong>{formatEuros(invoice.subtotalCents)}</strong>
        </div>

        <div>
          <span>IVA</span>
          <strong>{formatEuros(invoice.taxCents)}</strong>
        </div>

        <div className="invoice-summary-total">
          <span>Total</span>
          <strong>{formatEuros(invoice.totalCents)}</strong>
        </div>
      </div>

      <div className="invoice-footer">
        {invoice.paymentMethod && (
          <div>
            <h3>Método de pago</h3>
            <p>{invoice.paymentMethod}</p>
          </div>
        )}

        {businessSettings.invoiceFooterText && (
          <div>
            <h3>Notas</h3>
            <p>{businessSettings.invoiceFooterText}</p>
          </div>
        )}
      </div>
    </div>
  );
}
