import { useMemo, useState, useEffect } from "react";
import type { FormEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import type {
  Appointment,
  AppointmentStatus,
  BillingStatus,
} from "../../types/appointment";
import type { Patient } from "../../types/patient";
import type { Service } from "../../types/service";

const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID;
const GOOGLE_TOKEN_STORAGE_KEY = "gcal_token";
const GOOGLE_TOKEN_EXPIRES_AT_STORAGE_KEY = "gcal_token_expires_at";

type GoogleAuthResult = {
  access_token: string;
  expires_in: number;
};

type GoogleEventResult = {
  id: string;
  video_call_url?: string;
};

function isStoredTokenValid(token: string | null, expiresAt: string | null) {
  if (!token || !expiresAt) {
    return false;
  }

  return Number(expiresAt) > Date.now() + 60_000;
}

function getEventTimes(startDateStr: string, endDateStr: string) {
  const start = new Date(startDateStr);
  const end = new Date(endDateStr);

  return {
    start_iso: start.toISOString(),
    end_iso: end.toISOString(),
  };
}

type AppointmentsPageProps = {
  patients: Patient[];
  services: Service[];
  appointments: Appointment[];
  createAppointment: (appointment: Appointment) => Promise<void>;
  updateAppointment: (appointment: Appointment) => Promise<void>;
  updatePatient: (patient: Patient) => Promise<void>;
  deleteAppointment: (appointmentId: string) => Promise<{
    deleted: boolean;
    reason?: string;
  }>;
};

type AppointmentFormData = {
  patientId: string;
  serviceId: string;
  date: string;
  time: string;
  videoCallUrl: string;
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
    videoCallUrl: patients[0]?.videoCallUrl ?? "",
  };
}

function appointmentToFormData(
  appointment: Appointment,
  patients: Patient[]
): AppointmentFormData {
  const patient = patients.find((item) => item.id === appointment.patientId);

  return {
    patientId: appointment.patientId,
    serviceId: appointment.serviceId,
    date: formatDateForInput(appointment.startAt),
    time: formatTimeForInput(appointment.startAt),
    videoCallUrl: appointment.videoCallUrl ?? patient?.videoCallUrl ?? "",
  };
}

function normalizeWhatsAppPhone(phone: string) {
  const trimmedPhone = phone.trim();

  if (!trimmedPhone) {
    return "";
  }

  if (trimmedPhone.startsWith("+34")) {
    return trimmedPhone.replace(/\D/g, "");
  }

  const digits = trimmedPhone.replace(/\D/g, "");

  if (digits.length === 9) {
    return `34${digits}`;
  }

  return digits;
}

function formatAppointmentDay(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "";
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);

  const appointmentDay = new Date(date);
  appointmentDay.setHours(0, 0, 0, 0);

  if (appointmentDay.getTime() === today.getTime()) {
    return "hoy";
  }

  if (appointmentDay.getTime() === tomorrow.getTime()) {
    return "mañana";
  }

  return new Intl.DateTimeFormat("es-ES", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
}

function formatAppointmentTime(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "";
  }

  return new Intl.DateTimeFormat("es-ES", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function AppointmentsPage({
  patients,
  services,
  appointments,
  createAppointment,
  updateAppointment,
  updatePatient,
  deleteAppointment,
}: AppointmentsPageProps) {
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [editingAppointmentId, setEditingAppointmentId] = useState<string | null>(null);
  const [pendingDeleteAppointmentId, setPendingDeleteAppointmentId] = useState<
    string | null
  >(null);
  const [deleteReasonByAppointmentId, setDeleteReasonByAppointmentId] =
    useState<Record<string, string>>({});

  const [searchText, setSearchText] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

  const [formData, setFormData] = useState<AppointmentFormData>(() =>
    createInitialFormData(patients, services)
  );

  const [googleToken, setGoogleToken] = useState<string | null>(null);
  const [googleStatusMessage, setGoogleStatusMessage] = useState<string | null>(
    null
  );
  const [isConnectingGoogle, setIsConnectingGoogle] = useState(false);
  const [isSyncingGoogle, setIsSyncingGoogle] = useState(false);

  useEffect(() => {
    const hashParams = new URLSearchParams(window.location.hash.slice(1));
    const hashToken = hashParams.get("access_token");

    if (hashToken) {
      const expiresIn = Number(hashParams.get("expires_in") ?? "3600");
      const expiresAt = Date.now() + expiresIn * 1000;

      localStorage.setItem(GOOGLE_TOKEN_STORAGE_KEY, hashToken);
      localStorage.setItem(
        GOOGLE_TOKEN_EXPIRES_AT_STORAGE_KEY,
        String(expiresAt)
      );

      setGoogleToken(hashToken);
      setGoogleStatusMessage("Conectado a Google Calendar.");
      window.history.replaceState(null, "", window.location.pathname);
      return;
    }

    const savedToken = localStorage.getItem(GOOGLE_TOKEN_STORAGE_KEY);
    const expiresAt = localStorage.getItem(
      GOOGLE_TOKEN_EXPIRES_AT_STORAGE_KEY
    );

    if (isStoredTokenValid(savedToken, expiresAt)) {
      setGoogleToken(savedToken);
      setGoogleStatusMessage("Conectado a Google Calendar.");
    } else {
      localStorage.removeItem(GOOGLE_TOKEN_STORAGE_KEY);
      localStorage.removeItem(GOOGLE_TOKEN_EXPIRES_AT_STORAGE_KEY);
    }
  }, []);

  useEffect(() => {
    if (!CLIENT_ID) {
      setGoogleStatusMessage("Falta configurar el identificador de Google.");
    }
  }, []);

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
    setFormData((current) => {
      if (field === "patientId") {
        const patient = patients.find((item) => item.id === value);

        return {
          ...current,
          patientId: value,
          videoCallUrl: patient?.videoCallUrl?.trim() || current.videoCallUrl,
        };
      }

      return { ...current, [field]: value };
    });
  }

  function getPatientName(patientId: string) {
    return patients.find((patient) => patient.id === patientId)?.fullName ?? "Paciente no encontrado";
  }

  function getPatientVideoCallUrl(patientId: string) {
    return (
      patients.find((patient) => patient.id === patientId)?.videoCallUrl?.trim() ??
      ""
    );
  }

  function getPatient(patientId: string) {
    return patients.find((patient) => patient.id === patientId);
  }

  function getAppointmentVideoCallUrl(appointment: Appointment) {
    return (
      appointment.videoCallUrl?.trim() ||
      getPatientVideoCallUrl(appointment.patientId)
    );
  }

  function getServiceName(serviceId: string) {
    return services.find((service) => service.id === serviceId)?.name ?? "Servicio no encontrado";
  }

  async function connectGoogleCalendar() {
    if (!CLIENT_ID) {
      alert("Falta configurar Google Calendar en el archivo de entorno.");
      return;
    }

    try {
      setIsConnectingGoogle(true);
      setGoogleStatusMessage(
        "Se abrirá Google en el navegador para autorizar el calendario."
      );

      const authResult = await invoke<GoogleAuthResult>(
        "authenticate_google_calendar",
        {
          clientId: CLIENT_ID,
        }
      );

      const expiresAt = Date.now() + authResult.expires_in * 1000;

      localStorage.setItem(GOOGLE_TOKEN_STORAGE_KEY, authResult.access_token);
      localStorage.setItem(
        GOOGLE_TOKEN_EXPIRES_AT_STORAGE_KEY,
        String(expiresAt)
      );

      setGoogleToken(authResult.access_token);
      setGoogleStatusMessage("Conectado a Google Calendar.");

      void syncPendingAppointments(authResult.access_token);
    } catch (error) {
      console.error("Error conectando Google Calendar", error);
      setGoogleStatusMessage(
        `No se pudo conectar con Google Calendar. Detalle: ${String(error)}`
      );
    } finally {
      setIsConnectingGoogle(false);
    }
  }

  function disconnectGoogleCalendar() {
    localStorage.removeItem(GOOGLE_TOKEN_STORAGE_KEY);
    localStorage.removeItem(GOOGLE_TOKEN_EXPIRES_AT_STORAGE_KEY);
    setGoogleToken(null);
    setGoogleStatusMessage("Google Calendar desconectado.");
  }

  function buildGoogleEvent(appointment: Appointment, forceGenerateMeet = false) {
    const videoCallUrl = getAppointmentVideoCallUrl(appointment);
    const descriptionLines = ["Cita creada desde ConsultaLocal"];

    if (videoCallUrl) {
      descriptionLines.push(`Google Meet: ${videoCallUrl}`);
    }

    return {
      summary: `Consulta: ${getPatientName(appointment.patientId)}`,
      description: descriptionLines.join("\n"),
      location: videoCallUrl || undefined,
      generate_meet: forceGenerateMeet,
      ...getEventTimes(appointment.startAt, appointment.endAt),
    };
  }

  async function syncAppointmentWithGoogle(
    appointment: Appointment,
    token = googleToken
  ): Promise<Appointment> {
    if (!token) {
      return {
        ...appointment,
        syncStatus: "not_synced",
      };
    }

    try {
      const patient = getPatient(appointment.patientId);
      const shouldGenerateMeet =
        !appointment.googleEventId && !patient?.videoCallUrl?.trim();
      const event = buildGoogleEvent(appointment, shouldGenerateMeet);

      if (appointment.googleEventId) {
        await invoke("update_google_event", {
          token,
          eventId: appointment.googleEventId,
          event,
        });

        return {
          ...appointment,
          syncStatus: "synced",
          lastSyncedAt: new Date().toISOString(),
        };
      }

      const googleEvent = await invoke<GoogleEventResult>("create_google_event", {
        token,
        event,
      });

      if (patient && googleEvent.video_call_url && !patient.videoCallUrl?.trim()) {
        appointment.videoCallUrl = googleEvent.video_call_url;

        const updatedPatient: Patient = {
          ...patient,
          videoCallUrl: googleEvent.video_call_url,
          updatedAt: new Date().toISOString(),
        };

        await updatePatient(updatedPatient);

        await invoke("update_google_event", {
          token,
          eventId: googleEvent.id,
          event: {
            summary: `Consulta: ${updatedPatient.fullName}`,
            description: [
              "Cita creada desde ConsultaLocal",
              `Google Meet: ${googleEvent.video_call_url}`,
            ].join("\n"),
            location: googleEvent.video_call_url,
            generate_meet: false,
            ...getEventTimes(appointment.startAt, appointment.endAt),
          },
        });
      }

      return {
        ...appointment,
        googleEventId: googleEvent.id,
        videoCallUrl:
          appointment.videoCallUrl ?? googleEvent.video_call_url ?? "",
        syncStatus: "synced",
        lastSyncedAt: new Date().toISOString(),
      };
    } catch (error) {
      console.error("Error sincronizando con Google Calendar", error);
      setGoogleStatusMessage(
        "No se pudo sincronizar con Google Calendar. Vuelve a conectar si hace falta."
      );

      return {
        ...appointment,
        syncStatus: "sync_error",
      };
    }
  }

  function resetForm() {
    setFormData(createInitialFormData(patients, services));
    setEditingAppointmentId(null);
    setPendingDeleteAppointmentId(null);
    setIsFormOpen(false);
  }

  function startCreateAppointment() {
    setFormData(createInitialFormData(patients, services));
    setEditingAppointmentId(null);
    setPendingDeleteAppointmentId(null);
    setDeleteReasonByAppointmentId({});
    setIsFormOpen(true);
  }

  function startEditAppointment(appointment: Appointment) {
    setFormData(appointmentToFormData(appointment, patients));
    setEditingAppointmentId(appointment.id);
    setPendingDeleteAppointmentId(null);
    setDeleteReasonByAppointmentId({});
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
          videoCallUrl:
            formData.videoCallUrl.trim() ||
            getPatientVideoCallUrl(formData.patientId),
          priceCents: service.defaultPriceCents,
          updatedAt: now,
        };

        const appointmentToSave = googleToken
          ? await syncAppointmentWithGoogle(updatedAppointment)
          : updatedAppointment;

        await updateAppointment(appointmentToSave);
      } else {
        const newAppointment: Appointment = {
          id: crypto.randomUUID(),
          patientId: formData.patientId,
          serviceId: formData.serviceId,
          startAt: startAt.toISOString(),
          endAt: endAt.toISOString(),
          status: "scheduled",
          billingStatus: "not_billable",
          priceCents: service.defaultPriceCents,
          videoCallUrl:
            formData.videoCallUrl.trim() ||
            getPatientVideoCallUrl(formData.patientId),
          syncStatus: "not_synced",
          adminNotes: "",
          createdAt: now,
          updatedAt: now,
        };

        const appointmentToSave = googleToken
          ? await syncAppointmentWithGoogle(newAppointment)
          : newAppointment;

        await createAppointment(appointmentToSave);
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
      if (googleToken && appointment.googleEventId) {
        try {
          await invoke("delete_google_event", {
            token: googleToken,
            eventId: appointment.googleEventId,
          });
          updatedAppointment.googleEventId = undefined;
          updatedAppointment.syncStatus = "synced";
          updatedAppointment.lastSyncedAt = new Date().toISOString();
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

  async function syncPendingAppointments(token = googleToken) {
    if (!token) {
      await connectGoogleCalendar();
      return;
    }

    const pendingAppointments = appointments.filter(
      (appointment) =>
        appointment.status === "scheduled" &&
        (appointment.syncStatus === "not_synced" ||
          appointment.syncStatus === "sync_error" ||
          !appointment.googleEventId)
    );

    if (pendingAppointments.length === 0) {
      setGoogleStatusMessage("No hay sesiones pendientes de sincronizar.");
      return;
    }

    setIsSyncingGoogle(true);
    setGoogleStatusMessage("Sincronizando sesiones pendientes...");

    try {
      let syncedCount = 0;

      for (const appointment of pendingAppointments) {
        const syncedAppointment = await syncAppointmentWithGoogle(
          appointment,
          token
        );
        await updateAppointment(syncedAppointment);

        if (syncedAppointment.syncStatus === "synced") {
          syncedCount += 1;
        }
      }

      setGoogleStatusMessage(
        `${syncedCount} de ${pendingAppointments.length} sesión${
          pendingAppointments.length === 1 ? "" : "es"
        } sincronizada${syncedCount === 1 ? "" : "s"} con Google Calendar.`
      );
    } catch (error) {
      console.error("Error sincronizando sesiones pendientes", error);
      setGoogleStatusMessage(
        `Google Calendar está conectado, pero no se pudieron sincronizar las sesiones. Detalle: ${String(
          error
        )}`
      );
    } finally {
      setIsSyncingGoogle(false);
    }
  }

  async function openWhatsAppReminder(appointment: Appointment) {
    const patient = getPatient(appointment.patientId);

    if (!patient) {
      alert("No se ha encontrado el paciente de esta sesión.");
      return;
    }

    if (!patient.phone?.trim()) {
      alert("Este paciente no tiene teléfono guardado.");
      return;
    }

    const phone = normalizeWhatsAppPhone(patient.phone);

    if (!phone) {
      alert("El teléfono del paciente no es válido para WhatsApp.");
      return;
    }

    const day = appointment.startAt ? formatAppointmentDay(appointment.startAt) : "";
    const time = appointment.startAt
      ? formatAppointmentTime(appointment.startAt)
      : "";
    const videoCallUrl = getAppointmentVideoCallUrl(appointment);

    if (!day || !time) {
      alert("Esta sesión no tiene fecha u hora válida.");
      return;
    }

    if (!videoCallUrl) {
      alert("Esta sesión no tiene enlace de Google Meet guardado.");
      return;
    }

    const message = `Hola ${patient.fullName}😊

Te dejo por aquí el enlace para conectarte a la sesión de ${day} a las ${time}:
${videoCallUrl}

Si te surge cualquier imprevisto, avísame sin problema.

Un abrazo,
Miriam`;

    try {
      await openUrl(
        `https://wa.me/${phone}?text=${encodeURIComponent(message)}`
      );
    } catch (error) {
      console.error("Error abriendo WhatsApp", error);
      alert("No se pudo abrir WhatsApp.");
    }
  }

  async function handleDeleteAppointment(appointment: Appointment) {
    if (
      appointment.invoiceId ||
      appointment.billingStatus === "invoiced" ||
      appointment.billingStatus === "paid"
    ) {
      setDeleteReasonByAppointmentId((current) => ({
        ...current,
        [appointment.id]:
          appointment.billingStatus === "paid"
            ? "No se puede eliminar porque ya está marcada como pagada. Así se conserva el historial económico."
            : "No se puede eliminar porque ya está incluida en una factura. Así se evita romper el historial de facturación.",
      }));
      return;
    }

    try {
      if (googleToken && appointment.googleEventId) {
        await invoke("delete_google_event", {
          token: googleToken,
          eventId: appointment.googleEventId,
        });
      }

      const result = await deleteAppointment(appointment.id);

      if (result.deleted && editingAppointmentId === appointment.id) {
        resetForm();
      }

      if (result.deleted) {
        setPendingDeleteAppointmentId(null);
        setDeleteReasonByAppointmentId((current) => {
          const next = { ...current };
          delete next[appointment.id];
          return next;
        });
      } else if (result.reason) {
        setDeleteReasonByAppointmentId((current) => ({
          ...current,
          [appointment.id]: result.reason ?? "",
        }));
      }
    } catch (error) {
      console.error("Error eliminando sesión", error);
      alert("No se pudo eliminar la sesión.");
    }
  }

  return (
    <section>
      <div className="page-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
        <div>
          <h2>Agenda / Sesiones</h2>
          <p>Alta, búsqueda, edición y estado de facturación de sesiones.</p>
          
          <div className="google-calendar-panel">
            {!googleToken ? (
              <button
                type="button"
                onClick={() => {
                  void connectGoogleCalendar();
                }}
                disabled={isConnectingGoogle}
              >
                {isConnectingGoogle
                  ? "Conectando..."
                  : "Conectar Google Calendar"}
              </button>
            ) : (
              <>
                <span className="google-calendar-status">
                  Conectado a Google Calendar
                </span>

                <button
                  type="button"
                  onClick={() => {
                    void syncPendingAppointments();
                  }}
                  disabled={isSyncingGoogle}
                >
                  {isSyncingGoogle
                    ? "Sincronizando..."
                    : "Sincronizar pendientes"}
                </button>

                <button type="button" onClick={disconnectGoogleCalendar}>
                  Desconectar
                </button>
              </>
            )}

            {googleStatusMessage && (
              <p className="helper-text">{googleStatusMessage}</p>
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

          <label>
            Enlace de Google Meet
            <input
              value={formData.videoCallUrl}
              onChange={(event) =>
                handleChange("videoCallUrl", event.target.value)
              }
              placeholder="https://meet.google.com/..."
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
            {getAppointmentVideoCallUrl(appointment) && (
              <p>Meet: {getAppointmentVideoCallUrl(appointment)}</p>
            )}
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
                  void openWhatsAppReminder(appointment);
                }}
              >
                Enviar WhatsApp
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

              <button
                type="button"
                className="danger-button"
                onClick={() => {
                  setPendingDeleteAppointmentId(appointment.id);
                  setDeleteReasonByAppointmentId((current) => {
                    const next = { ...current };
                    delete next[appointment.id];
                    return next;
                  });
                }}
              >
                Eliminar
              </button>

              {pendingDeleteAppointmentId === appointment.id && (
                <>
                  <button
                    type="button"
                    className="danger-button danger-button-solid"
                    onClick={() => {
                      void handleDeleteAppointment(appointment);
                    }}
                  >
                    Confirmar eliminación
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setPendingDeleteAppointmentId(null);
                      setDeleteReasonByAppointmentId((current) => {
                        const next = { ...current };
                        delete next[appointment.id];
                        return next;
                      });
                    }}
                  >
                    No eliminar
                  </button>
                </>
              )}

              {deleteReasonByAppointmentId[appointment.id] && (
                <p className="delete-reason">
                  {deleteReasonByAppointmentId[appointment.id]}
                </p>
              )}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
