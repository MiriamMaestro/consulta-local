import type { Patient } from "../../types/patient";

export const mockPatients: Patient[] = [
  {
    id: "1",
    fullName: "Ana López",
    phone: "600 000 001",
    email: "ana@example.com",
    taxId: "00000000A",
    billingAddress: "Calle Ejemplo 1, Madrid",
    adminNotes: "Paciente de prueba",
    isActive: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: "2",
    fullName: "Marta Ruiz",
    phone: "600 000 002",
    email: "marta@example.com",
    taxId: "00000000B",
    billingAddress: "Calle Ejemplo 2, Madrid",
    adminNotes: "",
    isActive: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
];