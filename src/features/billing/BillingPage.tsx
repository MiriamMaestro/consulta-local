import { useMemo, useState } from "react";
import type { Appointment } from "../../types/appointment";
import type { Patient } from "../../types/patient";
import type { Service } from "../../types/service";

type BillingPageProps = {
  patients: Patient[];
  services: Service[];
  appointments: Appointment[];
  generateMonthlyInvoice: (
    patientId: string,
    appointmentIds: string[]
  ) => Promise<void>;
};

type BillingGroup = {
  groupKey: string;
  patient: Patient;
  year: number;
  month: number;
  monthLabel: string;
  appointments: Appointment[];
  totalCents: number;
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

function formatMonthLabel(year: number, month: number) {
  return new Intl.DateTimeFormat("es-ES", {
    month: "long",
    year: "numeric",
  }).format(new Date(year, month, 1));
}

function getServiceName(services: Service[], serviceId: string) {
  return (
    services.find((service) => service.id === serviceId)?.name ??
    "Servicio no encontrado"
  );
}

function getMonthKey(appointment: Appointment) {
  const date = new Date(appointment.startAt);
  const year = date.getFullYear();
  const month = date.getMonth();

  return {
    year,
    month,
    key: `${appointment.patientId}-${year}-${month}`,
  };
}

export function BillingPage({
  patients,
  services,
  appointments,
  generateMonthlyInvoice,
}: BillingPageProps) {
  const [generatingGroupKey, setGeneratingGroupKey] = useState<string | null>(
    null
  );

  const billingGroups = useMemo<BillingGroup[]>(() => {
    const pendingAppointments = appointments.filter(
      (appointment) =>
        appointment.status === "completed" &&
        appointment.billingStatus === "pending"
    );

    const grouped = new Map<
      string,
      {
        patientId: string;
        year: number;
        month: number;
        appointments: Appointment[];
      }
    >();

    for (const appointment of pendingAppointments) {
      const { year, month, key } = getMonthKey(appointment);

      const existing = grouped.get(key);

      if (existing) {
        grouped.set(key, {
          ...existing,
          appointments: [...existing.appointments, appointment],
        });
      } else {
        grouped.set(key, {
          patientId: appointment.patientId,
          year,
          month,
          appointments: [appointment],
        });
      }
    }

    return Array.from(grouped.entries())
      .map(([groupKey, group]) => {
        const patient = patients.find((item) => item.id === group.patientId);

        if (!patient) {
          return null;
        }

        const sortedAppointments = [...group.appointments].sort(
          (a, b) =>
            new Date(a.startAt).getTime() - new Date(b.startAt).getTime()
        );

        const totalCents = sortedAppointments.reduce(
          (sum, appointment) => sum + appointment.priceCents,
          0
        );

        return {
          groupKey,
          patient,
          year: group.year,
          month: group.month,
          monthLabel: formatMonthLabel(group.year, group.month),
          appointments: sortedAppointments,
          totalCents,
        };
      })
      .filter((group): group is BillingGroup => group !== null)
      .sort((a, b) => {
        const dateA = new Date(a.year, a.month, 1).getTime();
        const dateB = new Date(b.year, b.month, 1).getTime();

        if (dateA !== dateB) {
          return dateB - dateA;
        }

        return a.patient.fullName.localeCompare(b.patient.fullName);
      });
  }, [appointments, patients]);

  async function handleGenerateInvoice(group: BillingGroup) {
    try {
      setGeneratingGroupKey(group.groupKey);

      await generateMonthlyInvoice(
        group.patient.id,
        group.appointments.map((appointment) => appointment.id)
      );
    } catch (error) {
      console.error("Error generando factura mensual", error);
      alert("No se pudo generar la factura.");
    } finally {
      setGeneratingGroupKey(null);
    }
  }

  return (
    <section>
      <div className="page-header">
        <div>
          <h2>Facturación mensual</h2>
          <p>
            Sesiones realizadas pendientes de facturar, agrupadas por cliente y
            mes.
          </p>
        </div>
      </div>

      {billingGroups.length === 0 ? (
        <article className="card">
          <h3>No hay sesiones pendientes de facturar</h3>
          <p>
            Cuando marques una sesión facturable como realizada, aparecerá aquí
            agrupada por cliente y mes.
          </p>
        </article>
      ) : (
        <div className="card-list">
          {billingGroups.map((group) => (
            <article className="card" key={group.groupKey}>
              <div className="billing-card-header">
                <div>
                  <strong>{group.patient.fullName}</strong>
                  <p>
                    <strong>Mes:</strong> {group.monthLabel}
                  </p>
                </div>

                <div>
                  <strong>{formatEuros(group.totalCents)}</strong>
                </div>
              </div>

              <p>
                {group.appointments.length} sesión
                {group.appointments.length === 1 ? "" : "es"} pendiente
                {group.appointments.length === 1 ? "" : "s"} de facturar
              </p>

              <div className="invoice-lines">
                {group.appointments.map((appointment) => (
                  <div className="invoice-line" key={appointment.id}>
                    <span>{formatDate(appointment.startAt)}</span>
                    <span>{getServiceName(services, appointment.serviceId)}</span>
                    <span>{formatEuros(appointment.priceCents)}</span>
                  </div>
                ))}
              </div>

              <div className="card-actions">
                <button
                  type="button"
                  className="primary-button"
                  disabled={generatingGroupKey === group.groupKey}
                  onClick={() => {
                    void handleGenerateInvoice(group);
                  }}
                >
                  {generatingGroupKey === group.groupKey
                    ? "Generando..."
                    : `Generar factura de ${group.monthLabel}`}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}