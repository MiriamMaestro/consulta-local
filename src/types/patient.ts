export type Patient = {
  id: string;
  fullName: string;
  phone?: string;
  email?: string;
  taxId?: string;
  billingAddress?: string;
  adminNotes?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};