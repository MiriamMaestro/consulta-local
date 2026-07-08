import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { appDataDir, documentDir, join } from "@tauri-apps/api/path";
import { mkdir, readFile, writeFile } from "@tauri-apps/plugin-fs";
import { openPath } from "@tauri-apps/plugin-opener";

import type { BusinessSettings } from "../../types/businessSettings";

type SettingsPageProps = {
  businessSettings: BusinessSettings;
  setBusinessSettings: (settings: BusinessSettings) => Promise<void>;
  resetAllData: () => Promise<void>;
};

function getBackupTimestamp() {
  const now = new Date();

  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  const hour = String(now.getHours()).padStart(2, "0");
  const minute = String(now.getMinutes()).padStart(2, "0");

  return `${year}-${month}-${day}-${hour}${minute}`;
}

export function SettingsPage({
  businessSettings,
  setBusinessSettings,
  resetAllData,
}: SettingsPageProps) {
  const [formData, setFormData] = useState<BusinessSettings>(businessSettings);
  const [isSaving, setIsSaving] = useState(false);
  const [isCreatingBackup, setIsCreatingBackup] = useState(false);
  const [isResettingData, setIsResettingData] = useState(false);
  const [isResetConfirmVisible, setIsResetConfirmVisible] = useState(false);
  const [lastBackupPath, setLastBackupPath] = useState<string | null>(null);

  useEffect(() => {
    setFormData(businessSettings);
  }, [businessSettings]);

  function handleChange(field: keyof BusinessSettings, value: string) {
    setFormData((current) => ({
      ...current,
      [field]: field === "nextInvoiceNumber" ? Number(value) : value,
    }));
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!formData.businessName.trim()) {
      alert("El nombre fiscal es obligatorio.");
      return;
    }

    if (!formData.invoiceSeries.trim()) {
      alert("La serie de facturación es obligatoria.");
      return;
    }

    if (
      !Number.isFinite(formData.nextInvoiceNumber) ||
      formData.nextInvoiceNumber < 1
    ) {
      alert("El siguiente número de factura debe ser mayor que 0.");
      return;
    }

    try {
      setIsSaving(true);
      await setBusinessSettings(formData);
      alert("Ajustes guardados correctamente.");
    } catch (error) {
      console.error("Error guardando ajustes", error);
      alert("No se pudieron guardar los ajustes.");
    } finally {
      setIsSaving(false);
    }
  }

  async function createBackup() {
    try {
      setIsCreatingBackup(true);

      const appDataPath = await appDataDir();
      const databasePath = await join(appDataPath, "consulta-local.db");

      const documentsPath = await documentDir();
      const backupFolder = await join(documentsPath, "ConsultaLocal", "Backups");

      await mkdir(backupFolder, {
        recursive: true,
      });

      const backupPath = await join(
        backupFolder,
        `consulta-local-backup-${getBackupTimestamp()}.db`
      );

      const databaseBytes = await readFile(databasePath);

      await writeFile(backupPath, databaseBytes);

      setLastBackupPath(backupPath);

      alert("Copia de seguridad creada correctamente.");
    } catch (error) {
      console.error("Error creando copia de seguridad", error);
      alert("No se pudo crear la copia de seguridad.");
    } finally {
      setIsCreatingBackup(false);
    }
  }

  async function openBackupFolder() {
    try {
      const documentsPath = await documentDir();
      const backupFolder = await join(documentsPath, "ConsultaLocal", "Backups");

      await openPath(backupFolder);
    } catch (error) {
      console.error("Error abriendo carpeta de backups", error);
      alert("No se pudo abrir la carpeta de copias de seguridad.");
    }
  }

  async function handleResetAllData() {
    try {
      setIsResettingData(true);
      await resetAllData();
      setIsResetConfirmVisible(false);
      alert("Todos los datos de prueba se han borrado correctamente.");
    } catch (error) {
      console.error("Error borrando datos", error);
      alert("No se pudieron borrar los datos.");
    } finally {
      setIsResettingData(false);
    }
  }

  return (
    <section>
      <div className="page-header">
        <div>
          <h2>Ajustes</h2>
          <p>Datos fiscales, numeración de facturas y copias de seguridad.</p>
        </div>
      </div>

      <form className="form-card" onSubmit={handleSave}>
        <h3>Datos fiscales</h3>

        <label>
          Nombre fiscal
          <input
            value={formData.businessName}
            onChange={(event) =>
              handleChange("businessName", event.target.value)
            }
            placeholder="Ej. Miriam Maestro López"
          />
        </label>

        <label>
          NIF / CIF
          <input
            value={formData.taxId}
            onChange={(event) => handleChange("taxId", event.target.value)}
            placeholder="Ej. 12345678A"
          />
        </label>

        <label>
          Dirección fiscal
          <input
            value={formData.billingAddress}
            onChange={(event) =>
              handleChange("billingAddress", event.target.value)
            }
            placeholder="Dirección fiscal"
          />
        </label>

        <label>
          Email
          <input
            value={formData.email}
            onChange={(event) => handleChange("email", event.target.value)}
            placeholder="Email profesional"
          />
        </label>

        <label>
          Teléfono
          <input
            value={formData.phone}
            onChange={(event) => handleChange("phone", event.target.value)}
            placeholder="Teléfono profesional"
          />
        </label>

        <h3>Facturación</h3>

        <label>
          Método de pago
          <input
            value={formData.paymentMethod}
            onChange={(event) =>
              handleChange("paymentMethod", event.target.value)
            }
            placeholder="Ej. Bizum / transferencia / efectivo"
          />
        </label>

        <label>
          Serie de facturación
          <input
            value={formData.invoiceSeries}
            onChange={(event) =>
              handleChange("invoiceSeries", event.target.value)
            }
            placeholder="Ej. F-2026"
          />
        </label>

        <label>
          Siguiente número de factura
          <input
            type="number"
            min="1"
            value={formData.nextInvoiceNumber}
            onChange={(event) =>
              handleChange("nextInvoiceNumber", event.target.value)
            }
          />
        </label>

        <label>
          Texto inferior de factura
          <textarea
            value={formData.invoiceFooterText}
            onChange={(event) =>
              handleChange("invoiceFooterText", event.target.value)
            }
            placeholder="Texto que aparecerá al final de la factura"
          />
        </label>

        <div className="form-actions">
          <button type="submit" className="primary-button" disabled={isSaving}>
            {isSaving ? "Guardando..." : "Guardar ajustes"}
          </button>
        </div>
      </form>

      <div className="form-card">
        <h3>Copia de seguridad</h3>

        <p>
          Crea una copia local de la base de datos con pacientes, servicios,
          sesiones, facturas y ajustes.
        </p>

        <div className="form-actions">
          <button
            type="button"
            className="primary-button"
            disabled={isCreatingBackup}
            onClick={() => {
              void createBackup();
            }}
          >
            {isCreatingBackup
              ? "Creando copia..."
              : "Crear copia de seguridad"}
          </button>

          <button
            type="button"
            onClick={() => {
              void openBackupFolder();
            }}
          >
            Abrir carpeta de backups
          </button>
        </div>

        {lastBackupPath && (
          <p>
            Última copia creada:
            <br />
            <code>{lastBackupPath}</code>
          </p>
        )}
      </div>

      <div className="form-card">
        <h3>Google Calendar</h3>

        <p>
          La integración con Google Calendar se añadirá más adelante. Los eventos
          se crearán con información neutra, sin datos clínicos ni detalles
          sensibles.
        </p>
      </div>

      <div className="form-card danger-zone">
        <h3>Borrar datos</h3>

        <p>
          Borra pacientes, servicios, sesiones, facturas y ajustes guardados en
          esta app. No borra eventos que ya existan en Google Calendar.
        </p>

        <div className="form-actions">
          <button
            type="button"
            className="danger-button"
            disabled={isResettingData}
            onClick={() => setIsResetConfirmVisible(true)}
          >
            Borrar todos los datos
          </button>

          {isResetConfirmVisible && (
            <>
              <button
                type="button"
                className="danger-button danger-button-solid"
                disabled={isResettingData}
                onClick={() => {
                  void handleResetAllData();
                }}
              >
                {isResettingData ? "Borrando..." : "Confirmar borrado total"}
              </button>

              <button
                type="button"
                disabled={isResettingData}
                onClick={() => setIsResetConfirmVisible(false)}
              >
                No borrar
              </button>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
