export type Service = {
  id: string;
  name: string;
  durationMinutes: number;
  defaultPriceCents: number;
  isBillable: boolean;
  invoiceDescription: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};