import { useMemo, useState } from "react";
import type { FormEvent } from "react";
import type { Patient } from "../../types/patient";

type PatientsPageProps = {
  patients: Patient[];
  createPatient: (patient: Patient) => Promise<void>;
  updatePatient: (patient: Patient) => Promise<void>;
  deletePatient: (patientId: string) => Promise<{
    deleted: boolean;
    reason?: string;
  }>;
};

type PatientFormData = {
  fullName: string;
  phone: string;
  email: string;
  videoCallUrl: string;
  taxId: string;
  billingAddress: string;
  adminNotes: string;
  isActive: boolean;
};

function createEmptyFormData(): PatientFormData {
  return {
    fullName: "",
    phone: "",
    email: "",
    videoCallUrl: "",
    taxId: "",
    billingAddress: "",
    adminNotes: "",
    isActive: true,
  };
}

function patientToFormData(patient: Patient): PatientFormData {
  return {
    fullName: patient.fullName,
    phone: patient.phone ?? "",
    email: patient.email ?? "",
    videoCallUrl: patient.videoCallUrl ?? "",
    taxId: patient.taxId ?? "",
    billingAddress: patient.billingAddress ?? "",
    adminNotes: patient.adminNotes ?? "",
    isActive: patient.isActive,
  };
}

export function PatientsPage({
  patients,
  createPatient,
  updatePatient,
  deletePatient,
}: PatientsPageProps) {
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [editingPatientId, setEditingPatientId] = useState<string | null>(null);
  const [pendingDeletePatientId, setPendingDeletePatientId] = useState<
    string | null
  >(null);
  const [deleteReasonByPatientId, setDeleteReasonByPatientId] = useState<
    Record<string, string>
  >({});
  const [searchText, setSearchText] = useState("");

  const [formData, setFormData] =
    useState<PatientFormData>(createEmptyFormData);

  const filteredPatients = useMemo(() => {
    const normalizedSearch = searchText.trim().toLowerCase();

    if (!normalizedSearch) {
      return patients;
    }

    return patients.filter((patient) => {
      const searchableText = [
        patient.fullName,
        patient.phone,
        patient.email,
        patient.videoCallUrl,
        patient.taxId,
        patient.billingAddress,
        patient.adminNotes,
      ]
        .join(" ")
        .toLowerCase();

      return searchableText.includes(normalizedSearch);
    });
  }, [patients, searchText]);

  function handleChange(field: keyof PatientFormData, value: string | boolean) {
    setFormData((current) => ({
      ...current,
      [field]: value,
    }));
  }

  function resetForm() {
    setFormData(createEmptyFormData());
    setEditingPatientId(null);
    setPendingDeletePatientId(null);
    setIsFormOpen(false);
  }

  function startCreatePatient() {
    setFormData(createEmptyFormData());
    setEditingPatientId(null);
    setPendingDeletePatientId(null);
    setDeleteReasonByPatientId({});
    setIsFormOpen(true);
  }

  function startEditPatient(patient: Patient) {
    setFormData(patientToFormData(patient));
    setEditingPatientId(patient.id);
    setPendingDeletePatientId(null);
    setDeleteReasonByPatientId({});
    setIsFormOpen(true);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!formData.fullName.trim()) {
      alert("El nombre del paciente es obligatorio.");
      return;
    }

    const now = new Date().toISOString();

    try {
      setIsSaving(true);

      if (editingPatientId) {
        const existingPatient = patients.find(
          (patient) => patient.id === editingPatientId
        );

        if (!existingPatient) {
          alert("No se ha encontrado el paciente que quieres editar.");
          return;
        }

        const updatedPatient: Patient = {
          ...existingPatient,
          fullName: formData.fullName.trim(),
          phone: formData.phone.trim(),
          email: formData.email.trim(),
          videoCallUrl: formData.videoCallUrl.trim(),
          taxId: formData.taxId.trim(),
          billingAddress: formData.billingAddress.trim(),
          adminNotes: formData.adminNotes.trim(),
          isActive: formData.isActive,
          updatedAt: now,
        };

        await updatePatient(updatedPatient);
      } else {
        const newPatient: Patient = {
          id: crypto.randomUUID(),
          fullName: formData.fullName.trim(),
          phone: formData.phone.trim(),
          email: formData.email.trim(),
          videoCallUrl: formData.videoCallUrl.trim(),
          taxId: formData.taxId.trim(),
          billingAddress: formData.billingAddress.trim(),
          adminNotes: formData.adminNotes.trim(),
          isActive: true,
          createdAt: now,
          updatedAt: now,
        };

        await createPatient(newPatient);
      }

      resetForm();
    } catch (error) {
      console.error("Error guardando paciente", error);
      alert("No se pudo guardar el paciente.");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDeletePatient(patient: Patient) {
    try {
      const result = await deletePatient(patient.id);

      if (result.deleted && editingPatientId === patient.id) {
        resetForm();
      }

      if (result.deleted) {
        setPendingDeletePatientId(null);
        setDeleteReasonByPatientId((current) => {
          const next = { ...current };
          delete next[patient.id];
          return next;
        });
      } else if (result.reason) {
        setDeleteReasonByPatientId((current) => ({
          ...current,
          [patient.id]: result.reason ?? "",
        }));
      }
    } catch (error) {
      console.error("Error eliminando paciente", error);
      alert("No se pudo eliminar el paciente.");
    }
  }

  return (
    <section>
      <div className="page-header">
        <div>
          <h2>Pacientes</h2>
          <p>Alta, búsqueda y edición de pacientes.</p>
        </div>

        <button
          type="button"
          className="primary-button"
          onClick={startCreatePatient}
        >
          Nuevo paciente
        </button>
      </div>

      <div className="form-card">
        <label>
          Buscar paciente
          <input
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
            placeholder="Buscar por nombre, teléfono, email, NIF o dirección"
          />
        </label>

        <p>
          {filteredPatients.length} resultado
          {filteredPatients.length === 1 ? "" : "s"}
        </p>
      </div>

      {isFormOpen && (
        <form className="form-card" onSubmit={handleSubmit}>
          <h3>{editingPatientId ? "Editar paciente" : "Nuevo paciente"}</h3>

          <label>
            Nombre completo *
            <input
              value={formData.fullName}
              onChange={(event) =>
                handleChange("fullName", event.target.value)
              }
              placeholder="Nombre y apellidos"
            />
          </label>

          <label>
            Teléfono
            <input
              value={formData.phone}
              onChange={(event) => handleChange("phone", event.target.value)}
              placeholder="Teléfono"
            />
          </label>

          <label>
            Email
            <input
              value={formData.email}
              onChange={(event) => handleChange("email", event.target.value)}
              placeholder="Email"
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

          <label>
            NIF / DNI
            <input
              value={formData.taxId}
              onChange={(event) => handleChange("taxId", event.target.value)}
              placeholder="NIF / DNI"
            />
          </label>

          <label>
            Dirección de facturación
            <input
              value={formData.billingAddress}
              onChange={(event) =>
                handleChange("billingAddress", event.target.value)
              }
              placeholder="Dirección para facturas"
            />
          </label>

          <label>
            Notas administrativas
            <textarea
              value={formData.adminNotes}
              onChange={(event) =>
                handleChange("adminNotes", event.target.value)
              }
              placeholder="Notas internas no clínicas"
            />
          </label>

          {editingPatientId && (
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={formData.isActive}
                onChange={(event) =>
                  handleChange("isActive", event.target.checked)
                }
              />
              Paciente activo
            </label>
          )}

          <div className="form-actions">
            <button type="submit" className="primary-button" disabled={isSaving}>
              {isSaving
                ? "Guardando..."
                : editingPatientId
                  ? "Guardar cambios"
                  : "Guardar paciente"}
            </button>

            <button type="button" onClick={resetForm} disabled={isSaving}>
              Cancelar
            </button>
          </div>
        </form>
      )}

      <div className="card-list">
        {filteredPatients.map((patient) => (
          <article className="card" key={patient.id}>
            <h3>{patient.fullName}</h3>

            <p>
              <span
                className={`status-badge ${
                  patient.isActive ? "status-active" : "status-inactive"
                }`}
              >
                {patient.isActive ? "Activo" : "Inactivo"}
              </span>
            </p>

            {patient.phone && <p>Teléfono: {patient.phone}</p>}
            {patient.email && <p>Email: {patient.email}</p>}
            {patient.videoCallUrl && (
              <p>
                Google Meet:{" "}
                <a href={patient.videoCallUrl}>{patient.videoCallUrl}</a>
              </p>
            )}
            {patient.taxId && <p>NIF / DNI: {patient.taxId}</p>}
            {patient.billingAddress && (
              <p>Dirección: {patient.billingAddress}</p>
            )}
            {patient.adminNotes && <p>Notas: {patient.adminNotes}</p>}

            <div className="card-actions">
              <button
                type="button"
                onClick={() => startEditPatient(patient)}
              >
                Editar
              </button>

              <button
                type="button"
                className="danger-button"
                onClick={() => {
                  setPendingDeletePatientId(patient.id);
                  setDeleteReasonByPatientId((current) => {
                    const next = { ...current };
                    delete next[patient.id];
                    return next;
                  });
                }}
              >
                Eliminar
              </button>

              {pendingDeletePatientId === patient.id && (
                <>
                  <button
                    type="button"
                    className="danger-button danger-button-solid"
                    onClick={() => {
                      void handleDeletePatient(patient);
                    }}
                  >
                    Confirmar eliminación
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setPendingDeletePatientId(null);
                      setDeleteReasonByPatientId((current) => {
                        const next = { ...current };
                        delete next[patient.id];
                        return next;
                      });
                    }}
                  >
                    No eliminar
                  </button>
                </>
              )}

              {deleteReasonByPatientId[patient.id] && (
                <p className="delete-reason">
                  {deleteReasonByPatientId[patient.id]}
                </p>
              )}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
