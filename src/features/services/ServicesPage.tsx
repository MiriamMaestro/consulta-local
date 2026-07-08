import { useMemo, useState } from "react";
import type { FormEvent } from "react";
import type { Service } from "../../types/service";

type ServicesPageProps = {
  services: Service[];
  createService: (service: Service) => Promise<void>;
  updateService: (service: Service) => Promise<void>;
  deleteService: (serviceId: string) => Promise<{
    deleted: boolean;
    reason?: string;
  }>;
};

type ServiceFormData = {
  name: string;
  durationMinutes: string;
  defaultPriceEuros: string;
  isBillable: boolean;
  invoiceDescription: string;
  isActive: boolean;
};

function createEmptyFormData(): ServiceFormData {
  return {
    name: "",
    durationMinutes: "50",
    defaultPriceEuros: "50",
    isBillable: true,
    invoiceDescription: "Servicios profesionales realizados durante el mes",
    isActive: true,
  };
}

function serviceToFormData(service: Service): ServiceFormData {
  return {
    name: service.name,
    durationMinutes: String(service.durationMinutes),
    defaultPriceEuros: String(service.defaultPriceCents / 100),
    isBillable: service.isBillable,
    invoiceDescription: service.invoiceDescription,
    isActive: service.isActive,
  };
}

function formatEuros(cents: number) {
  return new Intl.NumberFormat("es-ES", {
    style: "currency",
    currency: "EUR",
  }).format(cents / 100);
}

export function ServicesPage({
  services,
  createService,
  updateService,
  deleteService,
}: ServicesPageProps) {
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [editingServiceId, setEditingServiceId] = useState<string | null>(null);
  const [pendingDeleteServiceId, setPendingDeleteServiceId] = useState<
    string | null
  >(null);
  const [deleteReasonByServiceId, setDeleteReasonByServiceId] = useState<
    Record<string, string>
  >({});
  const [searchText, setSearchText] = useState("");

  const [formData, setFormData] =
    useState<ServiceFormData>(createEmptyFormData);

  const filteredServices = useMemo(() => {
    const normalizedSearch = searchText.trim().toLowerCase();

    if (!normalizedSearch) {
      return services;
    }

    return services.filter((service) => {
      const searchableText = [
        service.name,
        service.durationMinutes,
        service.defaultPriceCents / 100,
        service.invoiceDescription,
        service.isBillable ? "facturable" : "no facturable",
        service.isActive ? "activo" : "inactivo",
      ]
        .join(" ")
        .toLowerCase();

      return searchableText.includes(normalizedSearch);
    });
  }, [services, searchText]);

  function handleChange(field: keyof ServiceFormData, value: string | boolean) {
    setFormData((current) => ({
      ...current,
      [field]: value,
    }));
  }

  function resetForm() {
    setFormData(createEmptyFormData());
    setEditingServiceId(null);
    setPendingDeleteServiceId(null);
    setIsFormOpen(false);
  }

  function startCreateService() {
    setFormData(createEmptyFormData());
    setEditingServiceId(null);
    setPendingDeleteServiceId(null);
    setDeleteReasonByServiceId({});
    setIsFormOpen(true);
  }

  function startEditService(service: Service) {
    setFormData(serviceToFormData(service));
    setEditingServiceId(service.id);
    setPendingDeleteServiceId(null);
    setDeleteReasonByServiceId({});
    setIsFormOpen(true);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!formData.name.trim()) {
      alert("El nombre del servicio es obligatorio.");
      return;
    }

    const duration = Number(formData.durationMinutes);
    const priceEuros = Number(formData.defaultPriceEuros.replace(",", "."));

    if (!Number.isFinite(duration) || duration <= 0) {
      alert("La duración debe ser un número mayor que 0.");
      return;
    }

    if (!Number.isFinite(priceEuros) || priceEuros < 0) {
      alert("El precio debe ser un número válido.");
      return;
    }

    const now = new Date().toISOString();

    try {
      setIsSaving(true);

      if (editingServiceId) {
        const existingService = services.find(
          (service) => service.id === editingServiceId
        );

        if (!existingService) {
          alert("No se ha encontrado el servicio que quieres editar.");
          return;
        }

        const updatedService: Service = {
          ...existingService,
          name: formData.name.trim(),
          durationMinutes: duration,
          defaultPriceCents: Math.round(priceEuros * 100),
          isBillable: formData.isBillable,
          invoiceDescription: formData.invoiceDescription.trim(),
          isActive: formData.isActive,
          updatedAt: now,
        };

        await updateService(updatedService);
      } else {
        const newService: Service = {
          id: crypto.randomUUID(),
          name: formData.name.trim(),
          durationMinutes: duration,
          defaultPriceCents: Math.round(priceEuros * 100),
          isBillable: formData.isBillable,
          invoiceDescription: formData.invoiceDescription.trim(),
          isActive: true,
          createdAt: now,
          updatedAt: now,
        };

        await createService(newService);
      }

      resetForm();
    } catch (error) {
      console.error("Error guardando servicio", error);
      alert("No se pudo guardar el servicio.");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDeleteService(service: Service) {
    try {
      const result = await deleteService(service.id);

      if (result.deleted && editingServiceId === service.id) {
        resetForm();
      }

      if (result.deleted) {
        setPendingDeleteServiceId(null);
        setDeleteReasonByServiceId((current) => {
          const next = { ...current };
          delete next[service.id];
          return next;
        });
      } else if (result.reason) {
        setDeleteReasonByServiceId((current) => ({
          ...current,
          [service.id]: result.reason ?? "",
        }));
      }
    } catch (error) {
      console.error("Error eliminando servicio", error);
      alert("No se pudo eliminar el servicio.");
    }
  }

  return (
    <section>
      <div className="page-header">
        <div>
          <h2>Servicios</h2>
          <p>Alta, búsqueda y edición de servicios.</p>
        </div>

        <button
          type="button"
          className="primary-button"
          onClick={startCreateService}
        >
          Nuevo servicio
        </button>
      </div>

      <div className="form-card">
        <label>
          Buscar servicio
          <input
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
            placeholder="Buscar por nombre, precio, duración o texto de factura"
          />
        </label>

        <p>
          {filteredServices.length} resultado
          {filteredServices.length === 1 ? "" : "s"}
        </p>
      </div>

      {isFormOpen && (
        <form className="form-card" onSubmit={handleSubmit}>
          <h3>{editingServiceId ? "Editar servicio" : "Nuevo servicio"}</h3>

          <label>
            Nombre del servicio *
            <input
              value={formData.name}
              onChange={(event) => handleChange("name", event.target.value)}
              placeholder="Ej. Sesión individual"
            />
          </label>

          <label>
            Duración en minutos
            <input
              value={formData.durationMinutes}
              onChange={(event) =>
                handleChange("durationMinutes", event.target.value)
              }
              placeholder="Ej. 50"
            />
          </label>

          <label>
            Precio habitual en euros
            <input
              value={formData.defaultPriceEuros}
              onChange={(event) =>
                handleChange("defaultPriceEuros", event.target.value)
              }
              placeholder="Ej. 50"
            />
          </label>

          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={formData.isBillable}
              onChange={(event) =>
                handleChange("isBillable", event.target.checked)
              }
            />
            Servicio facturable
          </label>

          {editingServiceId && (
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={formData.isActive}
                onChange={(event) =>
                  handleChange("isActive", event.target.checked)
                }
              />
              Servicio activo
            </label>
          )}

          <label>
            Texto para factura
            <input
              value={formData.invoiceDescription}
              onChange={(event) =>
                handleChange("invoiceDescription", event.target.value)
              }
              placeholder="Ej. Servicios profesionales realizados durante el mes"
            />
          </label>

          <div className="form-actions">
            <button type="submit" className="primary-button" disabled={isSaving}>
              {isSaving
                ? "Guardando..."
                : editingServiceId
                  ? "Guardar cambios"
                  : "Guardar servicio"}
            </button>

            <button type="button" onClick={resetForm} disabled={isSaving}>
              Cancelar
            </button>
          </div>
        </form>
      )}

      <div className="card-list">
        {filteredServices.map((service) => (
          <article className="card" key={service.id}>
            <h3>{service.name}</h3>

            <p>{service.isActive ? "Activo" : "Inactivo"}</p>
            <p>Duración: {service.durationMinutes} minutos</p>
            <p>Precio: {formatEuros(service.defaultPriceCents)}</p>
            <p>{service.isBillable ? "Facturable" : "No facturable"}</p>
            {service.invoiceDescription && (
              <p>Factura: {service.invoiceDescription}</p>
            )}

            <div className="card-actions">
              <button
                type="button"
                onClick={() => startEditService(service)}
              >
                Editar
              </button>

              <button
                type="button"
                className="danger-button"
                onClick={() => {
                  setPendingDeleteServiceId(service.id);
                  setDeleteReasonByServiceId((current) => {
                    const next = { ...current };
                    delete next[service.id];
                    return next;
                  });
                }}
              >
                Eliminar
              </button>

              {pendingDeleteServiceId === service.id && (
                <>
                  <button
                    type="button"
                    className="danger-button danger-button-solid"
                    onClick={() => {
                      void handleDeleteService(service);
                    }}
                  >
                    Confirmar eliminación
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setPendingDeleteServiceId(null);
                      setDeleteReasonByServiceId((current) => {
                        const next = { ...current };
                        delete next[service.id];
                        return next;
                      });
                    }}
                  >
                    No eliminar
                  </button>
                </>
              )}

              {deleteReasonByServiceId[service.id] && (
                <p className="delete-reason">
                  {deleteReasonByServiceId[service.id]}
                </p>
              )}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
