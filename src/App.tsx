import { useEffect, useState } from "react";
import "./App.css";

import type { Patient } from "./types/patient";
import type { Service } from "./types/service";
import type { Appointment } from "./types/appointment";
import type { BusinessSettings } from "./types/businessSettings";
import type { Invoice, InvoiceItem } from "./types/invoice";

import { PatientsPage } from "./features/patients/PatientsPage";
import { ServicesPage } from "./features/services/ServicesPage";
import { AppointmentsPage } from "./features/appointments/AppointmentsPage";
import { BillingPage } from "./features/billing/BillingPage";
import { InvoicesPage } from "./features/invoices/InvoicesPage";
import { SettingsPage } from "./features/settings/SettingsPage";

import { initDatabase } from "./lib/db/initDatabase";

import {
  createPatientInDb,
  deletePatientFromDb,
  getPatientsFromDb,
  updatePatientInDb,
} from "./lib/db/patientsRepository";

import {
  createServiceInDb,
  deleteServiceFromDb,
  getServicesFromDb,
  updateServiceInDb,
} from "./lib/db/servicesRepository";

import {
  createAppointmentInDb,
  deleteAppointmentFromDb,
  getAppointmentsFromDb,
  markAppointmentsAsPaidByInvoiceIdInDb,
  updateAppointmentInDb,
  updateAppointmentsInvoiceInDb,
} from "./lib/db/appointmentsRepository";

import {
  createInvoiceWithItemsInDb,
  getInvoiceItemsFromDb,
  getInvoicesFromDb,
  markInvoiceAsPaidInDb,
  updateInvoicePdfPathInDb,
} from "./lib/db/invoicesRepository";

import {
  getBusinessSettingsFromDb,
  saveBusinessSettingsToDb,
} from "./lib/db/businessSettingsRepository";
import { resetAllDataInDb } from "./lib/db/resetRepository";

type Page =
  | "patients"
  | "services"
  | "appointments"
  | "billing"
  | "invoices"
  | "settings";

export type DeleteResult = {
  deleted: boolean;
  reason?: string;
};

const defaultBusinessSettings: BusinessSettings = {
  businessName: "Miriam Maestro López",
  taxId: "",
  billingAddress: "",
  email: "",
  phone: "",
  paymentMethod: "Bizum / transferencia / efectivo",
  invoiceSeries: "F-2026",
  nextInvoiceNumber: 1,
  invoiceFooterText:
    "Factura correspondiente a servicios profesionales realizados durante el periodo indicado.",
};

function getMonthRangeFromAppointments(appointments: Appointment[]) {
  const dates = appointments.map((appointment) => new Date(appointment.startAt));
  const firstDate = new Date(Math.min(...dates.map((date) => date.getTime())));

  const periodStart = new Date(
    firstDate.getFullYear(),
    firstDate.getMonth(),
    1
  );

  const periodEnd = new Date(
    firstDate.getFullYear(),
    firstDate.getMonth() + 1,
    0
  );

  return {
    periodStart: periodStart.toISOString(),
    periodEnd: periodEnd.toISOString(),
  };
}

function App() {
  const [currentPage, setCurrentPage] = useState<Page>("patients");

  const [patients, setPatients] = useState<Patient[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);

  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [invoiceItems, setInvoiceItems] = useState<InvoiceItem[]>([]);

  const [businessSettings, setBusinessSettingsState] =
    useState<BusinessSettings>(defaultBusinessSettings);

  useEffect(() => {
    async function startDatabase() {
      if (!("__TAURI_INTERNALS__" in window)) {
        alert(
          "ConsultaLocal debe abrirse desde la ventana de escritorio de la app. Si la abres en el navegador, la base de datos local no está disponible."
        );
        return;
      }

      try {
        await initDatabase();

        const dbPatients = await getPatientsFromDb();
        setPatients(dbPatients);

        const dbServices = await getServicesFromDb();
        setServices(dbServices);

        const dbAppointments = await getAppointmentsFromDb();
        setAppointments(dbAppointments);

        const dbInvoices = await getInvoicesFromDb();
        setInvoices(dbInvoices);

        const dbInvoiceItems = await getInvoiceItemsFromDb();
        setInvoiceItems(dbInvoiceItems);

        const dbBusinessSettings = await getBusinessSettingsFromDb();

        if (dbBusinessSettings) {
          setBusinessSettingsState(dbBusinessSettings);
        } else {
          await saveBusinessSettingsToDb(defaultBusinessSettings);
          setBusinessSettingsState(defaultBusinessSettings);
        }
      } catch (error) {
        console.error("Error inicializando la base de datos", error);
        alert(
          "No se pudo abrir la base de datos local. Cierra la app y vuelve a abrirla desde la ventana de escritorio."
        );
      }
    }

    startDatabase();
  }, []);

  async function setBusinessSettings(settings: BusinessSettings) {
    await saveBusinessSettingsToDb(settings);
    setBusinessSettingsState(settings);
  }

  async function createPatient(patient: Patient) {
    await createPatientInDb(patient);

    setPatients((current) => [patient, ...current]);
  }

  async function updatePatient(patient: Patient) {
    await updatePatientInDb(patient);

    setPatients((current) =>
      current.map((item) => (item.id === patient.id ? patient : item))
    );
  }

  async function deletePatient(patientId: string): Promise<DeleteResult> {
    const patientAppointments = appointments.filter(
      (appointment) => appointment.patientId === patientId
    );

    if (patientAppointments.length > 0) {
      return {
        deleted: false,
        reason: `No se puede eliminar porque tiene ${
          patientAppointments.length
        } sesión${patientAppointments.length === 1 ? "" : "es"} asociada${
          patientAppointments.length === 1 ? "" : "s"
        }. Para conservar el historial, márcalo como inactivo.`,
      };
    }

    await deletePatientFromDb(patientId);

    setPatients((current) =>
      current.filter((patient) => patient.id !== patientId)
    );

    return { deleted: true };
  }

  async function createService(service: Service) {
    await createServiceInDb(service);

    setServices((current) => [service, ...current]);
  }

  async function updateService(service: Service) {
    await updateServiceInDb(service);

    setServices((current) =>
      current.map((item) => (item.id === service.id ? service : item))
    );
  }

  async function deleteService(serviceId: string): Promise<DeleteResult> {
    const serviceAppointments = appointments.filter(
      (appointment) => appointment.serviceId === serviceId
    );

    if (serviceAppointments.length > 0) {
      return {
        deleted: false,
        reason: `No se puede eliminar porque se ha usado en ${
          serviceAppointments.length
        } sesión${serviceAppointments.length === 1 ? "" : "es"}. Para conservar el historial, márcalo como inactivo.`,
      };
    }

    await deleteServiceFromDb(serviceId);

    setServices((current) =>
      current.filter((service) => service.id !== serviceId)
    );

    return { deleted: true };
  }

  async function createAppointment(appointment: Appointment) {
    await createAppointmentInDb(appointment);

    setAppointments((current) => [appointment, ...current]);
  }

  async function updateAppointment(appointment: Appointment) {
    await updateAppointmentInDb(appointment);

    setAppointments((current) =>
      current.map((item) => (item.id === appointment.id ? appointment : item))
    );
  }

  async function deleteAppointment(
    appointmentId: string
  ): Promise<DeleteResult> {
    const appointment = appointments.find((item) => item.id === appointmentId);

    if (!appointment) {
      return {
        deleted: false,
        reason: "No se puede eliminar porque la sesión ya no existe en la lista actual.",
      };
    }

    if (appointment.invoiceId || appointment.billingStatus === "invoiced") {
      return {
        deleted: false,
        reason:
          "No se puede eliminar porque ya está incluida en una factura. Así se evita romper el historial de facturación.",
      };
    }

    if (appointment.billingStatus === "paid") {
      return {
        deleted: false,
        reason:
          "No se puede eliminar porque ya está marcada como pagada. Así se conserva el historial económico.",
      };
    }

    await deleteAppointmentFromDb(appointmentId);

    setAppointments((current) =>
      current.filter((appointment) => appointment.id !== appointmentId)
    );

    return { deleted: true };
  }

  function getNextInvoiceNumber() {
    return `${businessSettings.invoiceSeries}-${String(
      businessSettings.nextInvoiceNumber
    ).padStart(3, "0")}`;
  }

  async function generateMonthlyInvoice(
    patientId: string,
    appointmentIds: string[]
  ) {
    const selectedAppointments = appointments.filter((appointment) =>
      appointmentIds.includes(appointment.id)
    );

    if (selectedAppointments.length === 0) {
      alert("No hay sesiones para facturar.");
      return;
    }

    const totalCents = selectedAppointments.reduce(
      (sum, appointment) => sum + appointment.priceCents,
      0
    );

    const now = new Date().toISOString();

    const { periodStart, periodEnd } =
      getMonthRangeFromAppointments(selectedAppointments);

    const invoiceId = crypto.randomUUID();

    const newInvoice: Invoice = {
      id: invoiceId,
      patientId,
      invoiceNumber: getNextInvoiceNumber(),
      issueDate: now,
      periodStart,
      periodEnd,
      status: "issued",
      subtotalCents: totalCents,
      taxCents: 0,
      totalCents,
      paymentMethod: businessSettings.paymentMethod,
      createdAt: now,
      updatedAt: now,
    };

    const groupedItems = new Map<
      string,
      {
        appointmentIds: string[];
        serviceId: string;
        description: string;
        firstServiceDate: string;
        quantity: number;
        unitPriceCents: number;
        totalCents: number;
      }
    >();

    for (const appointment of selectedAppointments) {
      const service = services.find((item) => item.id === appointment.serviceId);

      const description =
        service?.invoiceDescription?.trim() ||
        service?.name ||
        "Sesión profesional";

      const groupKey = `${appointment.serviceId}-${appointment.priceCents}`;

      const existingGroup = groupedItems.get(groupKey);

      if (existingGroup) {
        groupedItems.set(groupKey, {
          ...existingGroup,
          appointmentIds: [...existingGroup.appointmentIds, appointment.id],
          quantity: existingGroup.quantity + 1,
          totalCents: existingGroup.totalCents + appointment.priceCents,
          firstServiceDate:
            new Date(appointment.startAt).getTime() <
            new Date(existingGroup.firstServiceDate).getTime()
              ? appointment.startAt
              : existingGroup.firstServiceDate,
        });
      } else {
        groupedItems.set(groupKey, {
          appointmentIds: [appointment.id],
          serviceId: appointment.serviceId,
          description,
          firstServiceDate: appointment.startAt,
          quantity: 1,
          unitPriceCents: appointment.priceCents,
          totalCents: appointment.priceCents,
        });
      }
    }

    const newInvoiceItems: InvoiceItem[] = Array.from(groupedItems.values())
      .sort(
        (a, b) =>
          new Date(a.firstServiceDate).getTime() -
          new Date(b.firstServiceDate).getTime()
      )
      .map((group) => ({
        id: crypto.randomUUID(),
        invoiceId,
        appointmentId: group.appointmentIds[0],
        description: group.description,
        serviceDate: group.firstServiceDate,
        quantity: group.quantity,
        unitPriceCents: group.unitPriceCents,
        totalCents: group.totalCents,
      }));

    const updatedAppointments: Appointment[] = appointments.map(
      (appointment) => {
        if (!appointmentIds.includes(appointment.id)) {
          return appointment;
        }

        return {
          ...appointment,
          billingStatus: "invoiced",
          invoiceId,
          updatedAt: now,
        };
      }
    );

    const updatedBusinessSettings: BusinessSettings = {
      ...businessSettings,
      nextInvoiceNumber: businessSettings.nextInvoiceNumber + 1,
    };

    try {
      await createInvoiceWithItemsInDb(newInvoice, newInvoiceItems);
      await updateAppointmentsInvoiceInDb(appointmentIds, invoiceId, now);
      await saveBusinessSettingsToDb(updatedBusinessSettings);

      setInvoices((current) => [newInvoice, ...current]);
      setInvoiceItems((current) => [...newInvoiceItems, ...current]);
      setAppointments(updatedAppointments);
      setBusinessSettingsState(updatedBusinessSettings);

      setCurrentPage("invoices");
    } catch (error) {
      console.error("Error generando factura", error);
      alert("No se pudo generar la factura.");
    }
  }

  async function markInvoiceAsPaid(invoiceId: string) {
    const now = new Date().toISOString();

    try {
      await markInvoiceAsPaidInDb(invoiceId, now);
      await markAppointmentsAsPaidByInvoiceIdInDb(invoiceId, now);

      const refreshedInvoices = await getInvoicesFromDb();
      const refreshedAppointments = await getAppointmentsFromDb();

      setInvoices(refreshedInvoices);
      setAppointments(refreshedAppointments);
    } catch (error) {
      console.error("Error marcando factura como pagada", error);
      alert("No se pudo marcar la factura como pagada.");
    }
  }

  async function saveInvoicePdfPath(invoiceId: string, pdfPath: string) {
    const now = new Date().toISOString();

    await updateInvoicePdfPathInDb(invoiceId, pdfPath, now);

    setInvoices((current) =>
      current.map((invoice) => {
        if (invoice.id !== invoiceId) {
          return invoice;
        }

        return {
          ...invoice,
          pdfPath,
          updatedAt: now,
        };
      })
    );
  }

  async function resetAllData() {
    await resetAllDataInDb();

    await saveBusinessSettingsToDb(defaultBusinessSettings);

    setPatients([]);
    setServices([]);
    setAppointments([]);
    setInvoices([]);
    setInvoiceItems([]);
    setBusinessSettingsState(defaultBusinessSettings);
    setCurrentPage("settings");
  }

  const pendingBillingCount = appointments.filter(
    (appointment) =>
      appointment.status === "completed" &&
      appointment.billingStatus === "pending"
  ).length;

  const navItems: { id: Page; label: string; badge?: number }[] = [
    { id: "patients", label: "Pacientes" },
    { id: "services", label: "Servicios" },
    { id: "appointments", label: "Agenda" },
    {
      id: "billing",
      label: "Facturación mensual",
      badge: pendingBillingCount > 0 ? pendingBillingCount : undefined,
    },
    { id: "invoices", label: "Facturas" },
    { id: "settings", label: "Ajustes" },
  ];

  return (
    <div className="app">
      <aside className="app-sidebar">
        <div className="app-brand">
          <h1>ConsultaLocal</h1>
          <p>Gestión local de pacientes, sesiones y facturación.</p>
        </div>

        <nav className="app-nav">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`nav-button ${
                currentPage === item.id ? "active-menu-button" : ""
              }`}
              onClick={() => setCurrentPage(item.id)}
            >
              <span>{item.label}</span>
              {item.badge !== undefined && (
                <span className="nav-badge">{item.badge}</span>
              )}
            </button>
          ))}
        </nav>
      </aside>

      <main className="app-content">
      {currentPage === "patients" && (
        <PatientsPage
          patients={patients}
          createPatient={createPatient}
          updatePatient={updatePatient}
          deletePatient={deletePatient}
        />
      )}

      {currentPage === "services" && (
        <ServicesPage
          services={services}
          createService={createService}
          updateService={updateService}
          deleteService={deleteService}
        />
      )}

      {currentPage === "appointments" && (
        <AppointmentsPage
          patients={patients}
          services={services}
          appointments={appointments}
          createAppointment={createAppointment}
          updateAppointment={updateAppointment}
          updatePatient={updatePatient}
          deleteAppointment={deleteAppointment}
        />
      )}

      {currentPage === "billing" && (
        <BillingPage
          patients={patients}
          services={services}
          appointments={appointments}
          generateMonthlyInvoice={generateMonthlyInvoice}
        />
      )}

      {currentPage === "invoices" && (
        <InvoicesPage
          patients={patients}
          invoices={invoices}
          invoiceItems={invoiceItems}
          businessSettings={businessSettings}
          markInvoiceAsPaid={markInvoiceAsPaid}
          saveInvoicePdfPath={saveInvoicePdfPath}
        />
      )}

      {currentPage === "settings" && (
        <SettingsPage
          businessSettings={businessSettings}
          setBusinessSettings={setBusinessSettings}
          resetAllData={resetAllData}
        />
      )}
      </main>
    </div>
  );
}

export default App;
