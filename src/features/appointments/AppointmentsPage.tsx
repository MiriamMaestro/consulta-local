import { useMemo, useState, useEffect } from "react";
import type { FormEvent } from "react";
import { invoke } from '@tauri-apps/api/core';
import type {
  Appointment,
  AppointmentStatus,
  BillingStatus,
} from "../../types/appointment";
import type { Patient } from "../../types/patient";
import type { Service } from "../../types/service";

// --- CONFIGURACIÓN DE GOOGLE CALENDAR ---
// ¡IMPORTANTE! Reemplaza este CLIENT_ID por el que creaste en Google Cloud
const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID;
const SCOPES = "https://www.googleapis.com/auth/calendar.events";
const REDIRECT_URI = "http://localhost:1420";

function loginWithGoogle() {
  const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?client_id=${CLIENT_ID}&redirect_uri=${encodeURIComponent(REDIRECT_URI)}&response_type=token&scope=${encodeURIComponent(SCOPES)}`;
  window.location.href = authUrl;
}

function getEventTimes(startDateStr: string, durationMinutes: number) {
  const start = new Date(startDateStr);
  const end = new Date(start.getTime() + durationMinutes * 60000);
  return {
    start_iso: start.toISOString(),
    end_iso: end.toISOString()
  };
}
// ----------------------------------------

type AppointmentsPageProps = {
  patients: Patient[];
  services: Service[];
  appointments: Appointment[];
  createAppointment: (appointment: Appointment) => Promise<void>;
  updateAppointment: (appointment: Appointment) => Promise<void>;
};

type AppointmentFormData = {
  patientId: string;
  serviceId: string;
  date: string;
  time: string;
};

type StatusFilter = "all" | AppointmentStatus | "pending_billing";

function formatEuros(cents: number) {
  return new Intl.NumberFormat("es-ES", {
    style: "currency",
    currency: "EUR",
  }).format(cents / 100);
}

function formatDateTime(value: string) {
  return new Intl.DateTimeFormat("es-ES", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(value));
}

function formatDateForInput(value: string) {
  return new Date(value).toISOString().slice(0, 10);
}

function formatTimeForInput(value: string) {
  return new Date(value).toTimeString().slice(0, 5);
}

function getStatusLabel(status: AppointmentStatus) {
  const labels: Record<AppointmentStatus, string> = {
    scheduled: "Programada",
    completed: "Realizada",
    cancelled: "Cancelada",
    no_show: "No asistida",
  };

  return labels[status];
}

function getBillingStatusLabel(status: BillingStatus) {
  const labels: Record<BillingStatus, string> = {
    not_billable: "No facturable",
    pending: "Pendiente de facturar",
    invoiced: "Facturada",
    paid: "Pagada",
  };

  return labels[status];
}

function createInitialFormData(
  patients: Patient[],
  services: Service[]
): AppointmentFormData {
  return {
    patientId: patients[0]?.id ?? "",
    serviceId: services[0]?.id ?? "",
    date: new Date().toISOString().slice(0, 10),
    time: "10:00",
  };
}

function appointmentToFormData(appointment: Appointment): AppointmentFormData {
  return {
    patientId: appointment.patientId,
    serviceId: appointment.serviceId,
    date: formatDateForInput(appointment.startAt),
    time: formatTimeForInput(appointment.startAt),
  };
}

export function AppointmentsPage({
  patients,
  services,
  appointments,
  createAppointment,
  updateAppointment,
}: AppointmentsPageProps) {
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [editingAppointmentId, setEditingAppointmentId] = useState<string | null>(null);

  const [searchText, setSearchText] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

  const [formData, setFormData] = useState<AppointmentFormData>(() =>
    createInitialFormData(patients, services)
  );

  // --- ESTADO PARA EL TOKEN DE GOOGLE ---
  const [googleToken, setGoogleToken] = useState<string | null>(null);

  useEffect(() => {
    const hash = window.location.hash;
    if (hash) {
      const params = new URLSearchParams(hash.replace('#', '?'));
      const token = params.get('access_token');
      if (token) {
        setGoogleToken(token);
        localStorage.setItem('gcal_token', token);
        window.location.hash = ""; // Limpiar la URL para que quede bonita
      }
    } else {
      const savedToken = localStorage.getItem('gcal_token');
      if (savedToken) setGoogleToken(savedToken);
    }
  }, []);
  // ---------------------------------------

  const filteredAppointments = useMemo(() => {
    const normalizedSearch = searchText.trim().toLowerCase();

    return appointments.filter((appointment) => {
      const patient = patients.find((item) => item.id === appointment.patientId);
      const service = services.find((item) => item.id === appointment.serviceId);

      const matchesStatus =
        statusFilter === "all" ||
        appointment.status === statusFilter ||
        (statusFilter === "pending_billing" &&
          appointment.status === "completed" &&
          appointment.billingStatus === "pending");

      if (!matchesStatus) return false;
      if (!normalizedSearch) return true;

      const searchableText = [
        patient?.fullName,
        patient?.phone,
        patient?.email,
        service?.name,
        appointment.status,
        appointment.billingStatus,
        appointment.adminNotes,
      ].join(" ").toLowerCase();

      return searchableText.includes(normalizedSearch);
    });
  }, [appointments, patients, services, searchText, statusFilter]);

  function handleChange(field: keyof AppointmentFormData, value: string) {
    setFormData((current) => ({ ...current, [field]: value }));
  }

  function getPatientName(patientId: string) {
    return patients.find((patient) => patient.id === patientId)?.fullName ?? "Paciente no encontrado";
  }

  function getServiceName(serviceId: string) {
    return services.find((service) => service.id === serviceId)?.name ?? "Servicio no encontrado";
  }

  function resetForm() {
    setFormData(createInitialFormData(patients, services));
    setEditingAppointmentId(null);
    setIsFormOpen(false);
  }

  function startCreateAppointment() {
    setFormData(createInitialFormData(patients, services));
    setEditingAppointmentId(null);
    setIsFormOpen(true);
  }

  function startEditAppointment(appointment: Appointment) {
    setFormData(appointmentToFormData(appointment));
    setEditingAppointmentId(appointment.id);
    setIsFormOpen(true);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!formData.patientId || !formData.serviceId) {
      alert("El paciente y el servicio son obligatorios.");
      return;
    }

    const service = services.find((item) => item.id === formData.serviceId);
    if (!service) {
      alert("No se ha encontrado el servicio.");
      return;
    }
    
    const patientName = getPatientName(formData.patientId);

    const startAt = new Date(`${formData.date}T${formData.time}`);
    const endAt = new Date(startAt);
    endAt.setMinutes(endAt.getMinutes() + service.durationMinutes);
    const now = new Date().toISOString();

    try {
      setIsSaving(true);

      if (editingAppointmentId) {
        // --- EDITAR CITA ---
        const existingAppointment = appointments.find(a => a.id === editingAppointmentId);
        if (!existingAppointment) {
          alert("No se ha encontrado la sesión que quieres editar.");
          return;
        }

        const updatedAppointment: Appointment = {
          ...existingAppointment,
          patientId: formData.patientId,
          serviceId: formData.serviceId,
          startAt: startAt.toISOString(),
          endAt: endAt.toISOString(),
          priceCents: service.defaultPriceCents,
          updatedAt: now,
        };

        // Si tenemos token de Google y la cita ya estaba en Google
        if (googleToken && updatedAppointment.googleEventId) {
          const times = getEventTimes(updatedAppointment.startAt, service.durationMinutes);
          try {
            await invoke('update_google_event', {
              token: googleToken,
              eventId: updatedAppointment.googleEventId,
              event: {
                summary: `Consulta: ${patientName}`,
                description: updatedAppointment.adminNotes || "Cita modificada desde la app",
                ...times
              }
            });
            updatedAppointment.syncStatus = "synced";
          } catch (e) {
            console.error("Error sincronizando actualización:", e);
            updatedAppointment.syncStatus = "sync_error";
          }
        }

        await updateAppointment(updatedAppointment);
      } else {
        // --- CREAR CITA ---
        const newAppointment: Appointment = {
          id: crypto.randomUUID(),
          patientId: formData.patientId,
          serviceId: formData.serviceId,
          startAt: startAt.toISOString(),
          endAt: endAt.toISOString(),
          status: "scheduled",
          billingStatus: "not_billable",
          priceCents: service.defaultPriceCents,
          syncStatus: "not_synced",
          adminNotes: "",
          createdAt: now,
          updatedAt: now,
        };

        // Si el usuario conectó su Google Calendar, la mandamos a Google
        if (googleToken) {
          const times = getEventTimes(newAppointment.startAt, service.durationMinutes);
          try {
            const googleId = await invoke<string>('create_google_event', {
              token: googleToken,
              event: {
                summary: `Consulta: ${patientName}`,
                description: "Cita creada desde la app",
                ...times
              }
            });
            newAppointment.googleEventId = googleId;
            newAppointment.syncStatus = "synced";
          } catch (e) {
            console.error("Error sincronizando creación:", e);
            newAppointment.syncStatus = "sync_error";
          }
        }

        await createAppointment(newAppointment);
      }

      resetForm();
    } catch (error) {
      console.error("Error guardando sesión", error);
      alert("No se pudo guardar la sesión.");
    } finally {
      setIsSaving(false);
    }
  }

  async function markAsCompleted(appointmentId: string) {
    const appointment = appointments.find((item) => item.id === appointmentId);
    if (!appointment) return;
    const service = services.find((item) => item.id === appointment.serviceId);

    const updatedAppointment: Appointment = {
      ...appointment,
      status: "completed",
      billingStatus: service?.isBillable ? "pending" : "not_billable",
      updatedAt: new Date().toISOString(),
    };

    try {
      await updateAppointment(updatedAppointment);
    } catch (error) {
      console.error("Error actualizando sesión", error);
      alert("No se pudo marcar la sesión como realizada.");
    }
  }

  async function markAsCancelled(appointmentId: string) {
    const appointment = appointments.find((item) => item.id === appointmentId);
    if (!appointment) return;

    const updatedAppointment: Appointment = {
      ...appointment,
      status: "cancelled",
      billingStatus: "not_billable",
      updatedAt: new Date().toISOString(),
    };

    try {
      // Si cancelamos en nuestra app y está vinculada, la borramos en Google
      if (googleToken && appointment.googleEventId) {
        try {
          await invoke('delete_google_event', {
            token: googleToken,
            eventId: appointment.googleEventId
          });
          // Podríamos dejar el status en 'synced' porque refleja correctamente su estado externo
        } catch (e) {
          console.error("Error borrando en Google Calendar:", e);
          updatedAppointment.syncStatus = "sync_error";
        }
      }
      
      await updateAppointment(updatedAppointment);
    } catch (error) {
      console.error("Error cancelando sesión", error);
      alert("No se pudo cancelar la sesión.");
    }
  }

  async function markAsNoShow(appointmentId: string) {
    const appointment = appointments.find((item) => item.id === appointmentId);
    if (!appointment) return;

    const updatedAppointment: Appointment = {
      ...appointment,
      status: "no_show",
      billingStatus: "pending",
      updatedAt: new Date().toISOString(),
    };

    try {
      await updateAppointment(updatedAppointment);
    } catch (error) {
      console.error("Error actualizando sesión", error);
      alert("No se pudo marcar como no asistida.");
    }
  }

  return (
    <section>
      <div className="page-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
        <div>
          <h2>Agenda / Sesiones</h2>
          <p>Alta, búsqueda, edición y estado de facturación de sesiones.</p>
          
          {/* BOTÓN DE GOOGLE CALENDAR */}
          <div style={{ marginTop: '10px' }}>
            {!googleToken ? (
              <button onClick={loginWithGoogle} className="secondary-button" style={{ border: '1px solid #ccc', padding: '5px 10px', borderRadius: '4px', cursor: 'pointer' }}>
                📅 Conectar con Google Calendar
              </button>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', color: 'green', fontSize: '14px' }}>
                <span>✓ Conectado a Google Calendar</span>
                <button 
                  onClick={() => { localStorage.removeItem('gcal_token'); setGoogleToken(null); }}
                  style={{ background: 'none', border: 'none', color: 'red', textDecoration: 'underline', cursor: 'pointer', fontSize: '12px' }}
                >
                  Desconectar
                </button>
              </div>
            )}
          </div>
        </div>

        <button type="button" className="primary-button" onClick={startCreateAppointment}>
          Nueva sesión
        </button>
      </div>

      <div className="form-card">
        <label>
          Buscar sesión
          <input
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
            placeholder="Buscar por paciente, servicio, email, teléfono o estado"
          />
        </label>

        <label>
          Filtrar por estado
          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
          >
            <option value="all">Todas</option>
            <option value="scheduled">Programadas</option>
            <option value="completed">Realizadas</option>
            <option value="cancelled">Canceladas</option>
            <option value="no_show">No asistidas</option>
            <option value="pending_billing">Pendientes de facturar</option>
          </select>
        </label>

        <p>
          {filteredAppointments.length} resultado
          {filteredAppointments.length === 1 ? "" : "s"}
        </p>
      </div>

      {isFormOpen && (
        <form className="form-card" onSubmit={handleSubmit}>
          <h3>{editingAppointmentId ? "Editar sesión" : "Nueva sesión"}</h3>

          <label>
            Paciente
            <select
              value={formData.patientId}
              onChange={(event) => handleChange("patientId", event.target.value)}
            >
              <option value="">Selecciona paciente</option>
              {patients
                .filter((patient) => patient.isActive)
                .map((patient) => (
                  <option key={patient.id} value={patient.id}>
                    {patient.fullName}
                  </option>
                ))}
            </select>
          </label>

          <label>
            Servicio
            <select
              value={formData.serviceId}
              onChange={(event) => handleChange("serviceId", event.target.value)}
            >
              <option value="">Selecciona servicio</option>
              {services
                .filter((service) => service.isActive)
                .map((service) => (
                  <option key={service.id} value={service.id}>
                    {service.name} — {formatEuros(service.defaultPriceCents)}
                  </option>
                ))}
            </select>
          </label>

          <label>
            Fecha
            <input
              type="date"
              value={formData.date}
              onChange={(event) => handleChange("date", event.target.value)}
            />
          </label>

          <label>
            Hora
            <input
              type="time"
              value={formData.time}
              onChange={(event) => handleChange("time", event.target.value)}
            />
          </label>

          {editingAppointmentId && (
            <p>
              Al editar una sesión, el precio se actualizará según el servicio
              seleccionado.
            </p>
          )}

          <div className="form-actions">
            <button type="submit" className="primary-button" disabled={isSaving}>
              {isSaving
                ? "Guardando..."
                : editingAppointmentId
                  ? "Guardar cambios"
                  : "Guardar sesión"}
            </button>

            <button type="button" onClick={resetForm} disabled={isSaving}>
              Cancelar
            </button>
          </div>
        </form>
      )}

      <div className="card-list">
        {filteredAppointments.map((appointment) => (
          <article className="card" key={appointment.id}>
            <h3>{getPatientName(appointment.patientId)}</h3>
            <p>{getServiceName(appointment.serviceId)}</p>
            <p>{formatDateTime(appointment.startAt)}</p>
            <p>Precio: {formatEuros(appointment.priceCents)}</p>
            <p>Estado: {getStatusLabel(appointment.status)}</p>
            <p>
              Facturación:{" "}
              {getBillingStatusLabel(appointment.billingStatus)}
            </p>
            <p>
              Google Calendar:{" "}
              <span style={{ 
                color: appointment.syncStatus === 'synced' ? 'green' : 
                       appointment.syncStatus === 'sync_error' ? 'red' : 'gray' 
              }}>
                {appointment.syncStatus === "synced"
                  ? "Sincronizada"
                  : appointment.syncStatus === "sync_error"
                    ? "Error de sincronización"
                    : "No sincronizada"}
              </span>
            </p>

            <div className="card-actions">
              <button
                type="button"
                onClick={() => startEditAppointment(appointment)}
              >
                Editar
              </button>

              <button
                type="button"
                onClick={() => {
                  void markAsCompleted(appointment.id);
                }}
              >
                Marcar realizada
              </button>

              <button
                type="button"
                onClick={() => {
                  void markAsCancelled(appointment.id);
                }}
              >
                Cancelar
              </button>

              <button
                type="button"
                onClick={() => {
                  void markAsNoShow(appointment.id);
                }}
              >
                No asistida
              </button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}