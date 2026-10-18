import { Banknote, CreditCard, Landmark } from 'lucide-react';

/** Métodos de pago de un gasto, con su ícono y qué significan (Caja y panel usan los mismos). */
export const METODOS_GASTO = [
  { value: 'efectivo', label: 'Efectivo', desc: 'Sale de la caja del día', icono: Banknote },
  { value: 'transferencia', label: 'Transferencia', desc: 'Desde la cuenta del negocio', icono: Landmark },
  { value: 'externo', label: 'Externo', desc: 'No resta de la ganancia', icono: CreditCard },
];
