import { useState } from "react";
import html2canvas from "html2canvas";
import jsPDF from "jspdf";
import { documentDir, join } from "@tauri-apps/api/path";
import { mkdir, writeFile } from "@tauri-apps/plugin-fs";
import { openPath } from "@tauri-apps/plugin-opener";

import type { BusinessSettings } from "../../types/businessSettings";
import type { Invoice, InvoiceItem } from "../../types/invoice";
import type { Patient } from "../../types/patient";
import { InvoiceDocument } from "./InvoiceDocument";

type InvoicesPageProps = {
  patients: Patient[];
  invoices: Invoice[];
  invoiceItems: InvoiceItem[];
  businessSettings: BusinessSettings;
  markInvoiceAsPaid: (invoiceId: string) => Promise<void>;
  saveInvoicePdfPath: (invoiceId: string, pdfPath: string) => Promise<void>;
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

function getStatusClass(status: Invoice["status"]) {
  if (status === "paid") {
    return "status-paid";
  }

  if (status === "issued") {
    return "status-issued";
  }

  return "status-inactive";
}

function getStatusLabel(status: Invoice["status"]) {
  const labels: Record<Invoice["status"], string> = {
    draft: "Borrador",
    issued: "Emitida",
    paid: "Pagada",
    void: "Anulada",
  };

  return labels[status];
}

export function InvoicesPage({
  patients,
  invoices,
  invoiceItems,
  businessSettings,
  markInvoiceAsPaid,
  saveInvoicePdfPath,
}: InvoicesPageProps) {
  const [openInvoiceId, setOpenInvoiceId] = useState<string | null>(null);
  const [generatingPdfId, setGeneratingPdfId] = useState<string | null>(null);

  function toggleInvoice(invoiceId: string) {
    setOpenInvoiceId((current) => (current === invoiceId ? null : invoiceId));
  }

  function getPatientName(patientId: string) {
    return (
      patients.find((patient) => patient.id === patientId)?.fullName ??
      "Paciente no encontrado"
    );
  }

  async function generatePdf(invoice: Invoice) {
    const element = document.getElementById(`invoice-pdf-${invoice.id}`);

    if (!element) {
      alert("No se ha encontrado la factura para generar el PDF.");
      return;
    }

    try {
      setGeneratingPdfId(invoice.id);

      const canvas = await html2canvas(element, {
        scale: 2,
        backgroundColor: "#ffffff",
      });

      const imageData = canvas.toDataURL("image/png");

      const pdf = new jsPDF({
        orientation: "portrait",
        unit: "mm",
        format: "a4",
      });

      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();

      const imageWidth = pageWidth;
      const imageHeight = (canvas.height * imageWidth) / canvas.width;

      let position = 0;

      if (imageHeight <= pageHeight) {
        pdf.addImage(imageData, "PNG", 0, 0, imageWidth, imageHeight);
      } else {
        let heightLeft = imageHeight;

        pdf.addImage(imageData, "PNG", 0, position, imageWidth, imageHeight);
        heightLeft -= pageHeight;

        while (heightLeft > 0) {
          position = heightLeft - imageHeight;
          pdf.addPage();
          pdf.addImage(imageData, "PNG", 0, position, imageWidth, imageHeight);
          heightLeft -= pageHeight;
        }
      }

      const documentsPath = await documentDir();
      const invoicesFolder = await join(
        documentsPath,
        "ConsultaLocal",
        "Facturas"
      );

      await mkdir(invoicesFolder, {
        recursive: true,
      });

      const pdfPath = await join(invoicesFolder, `${invoice.invoiceNumber}.pdf`);

      const arrayBuffer = pdf.output("arraybuffer");
      const pdfBytes = new Uint8Array(arrayBuffer);

      await writeFile(pdfPath, pdfBytes);

      await saveInvoicePdfPath(invoice.id, pdfPath);

      alert(`PDF guardado correctamente en Documentos/ConsultaLocal/Facturas`);
    } catch (error) {
      console.error("Error generando PDF", error);
      alert("No se pudo generar el PDF.");
    } finally {
      setGeneratingPdfId(null);
    }
  }

  async function openPdf(invoice: Invoice) {
    if (!invoice.pdfPath) {
      alert("Esta factura todavía no tiene PDF guardado.");
      return;
    }

    try {
      await openPath(invoice.pdfPath);
    } catch (error) {
      console.error("Error abriendo PDF", error);
      alert("No se pudo abrir el PDF.");
    }
  }

  return (
    <section>
      <div className="page-header">
        <div>
          <h2>Facturas</h2>
          <p>Facturas mensuales emitidas y estado de pago.</p>
        </div>
      </div>

      {invoices.length === 0 ? (
        <article className="card">
          <h3>Todavía no hay facturas</h3>
          <p>
            Cuando generes una factura mensual desde “Facturación mensual”,
            aparecerá aquí.
          </p>
        </article>
      ) : (
        <div className="invoice-table-list">
          <div className="invoice-list-header">
            <span>Factura</span>
            <span>Paciente</span>
            <span>Fecha</span>
            <span>Total</span>
            <span>Estado</span>
            <span></span>
          </div>

          {invoices.map((invoice) => {
            const items = invoiceItems.filter(
              (item) => item.invoiceId === invoice.id
            );

            const isOpen = openInvoiceId === invoice.id;

            return (
              <article className="invoice-list-item" key={invoice.id}>
                <button
                  type="button"
                  className="invoice-row-button"
                  onClick={() => toggleInvoice(invoice.id)}
                >
                  <span>{invoice.invoiceNumber}</span>
                  <span>{getPatientName(invoice.patientId)}</span>
                  <span>{formatDate(invoice.issueDate)}</span>
                  <span>{formatEuros(invoice.totalCents)}</span>
                  <span>
                    <span
                      className={`status-badge ${getStatusClass(invoice.status)}`}
                    >
                      {getStatusLabel(invoice.status)}
                    </span>
                  </span>
                  <span>{isOpen ? "Ocultar" : "Ver"}</span>
                </button>

                {isOpen && (
                  <div className="invoice-dropdown">
                    <div id={`invoice-pdf-${invoice.id}`}>
                      <InvoiceDocument
                        invoice={invoice}
                        items={items}
                        patients={patients}
                        businessSettings={businessSettings}
                      />
                    </div>

                    <div className="card-actions">
                      {invoice.status !== "paid" &&
                        invoice.status !== "void" && (
                          <button
                            type="button"
                            className="primary-button"
                            onClick={() => {
                              void markInvoiceAsPaid(invoice.id);
                            }}
                          >
                            Marcar como pagada
                          </button>
                        )}

                      <button
                        type="button"
                        disabled={generatingPdfId === invoice.id}
                        onClick={() => {
                          void generatePdf(invoice);
                        }}
                      >
                        {generatingPdfId === invoice.id
                          ? "Generando PDF..."
                          : "Generar PDF"}
                      </button>

                      {invoice.pdfPath && (
                        <button
                          type="button"
                          onClick={() => {
                            void openPdf(invoice);
                          }}
                        >
                          Abrir PDF
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}