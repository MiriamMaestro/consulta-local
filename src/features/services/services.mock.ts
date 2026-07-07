import type { Service } from "../../types/service";

export const mockServices: Service[] = [
  {
    id: "1",
    name: "Sesión individual",
    durationMinutes: 50,
    defaultPriceCents: 5000,
    isBillable: true,
    invoiceDescription: "Servicios profesionales realizados durante el mes",
    isActive: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: "2",
    name: "Terapia de pareja",
    durationMinutes: 75,
    defaultPriceCents: 6000,
    isBillable: true,
    invoiceDescription: "Servicios profesionales realizados durante el mes",
    isActive: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: "3",
    name: "Primera entrevista",
    durationMinutes: 30,
    defaultPriceCents: 0,
    isBillable: false,
    invoiceDescription: "Primera entrevista informativa",
    isActive: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
];