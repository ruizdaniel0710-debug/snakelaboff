export type PrintProfileId = "standard" | "steady" | "high";
export type PrintMaterialId = "PLA" | "PETG" | "TPU";
export type ModelUnit = "mm" | "cm" | "m";

export const BED_MAX_CM = 32;
export const PARTS_MAX_CM = 96;
export const ASSEMBLY_FEE_PER_PART = 12000;

export const PRINT_PROFILES: Record<
  PrintProfileId,
  {
    id: PrintProfileId;
    label: string;
    detail: string;
    speedFactor: number;
    priceMultiplier: number;
    infillFactor: number;
  }
> = {
  standard: {
    id: "standard",
    label: "Standard · 0.20 mm",
    detail: "Equilibrio ideal entre detalle y precio",
    speedFactor: 1.0,
    priceMultiplier: 1.0,
    infillFactor: 0.22,
  },
  steady: {
    id: "steady",
    label: "Resistente · 0.16 mm",
    detail: "Mayor relleno y resistencia mecánica",
    speedFactor: 1.35,
    priceMultiplier: 1.2,
    infillFactor: 0.38,
  },
  high: {
    id: "high",
    label: "Alta Calidad · 0.12 mm",
    detail: "Acabado fino con capas casi invisibles",
    speedFactor: 1.85,
    priceMultiplier: 1.45,
    infillFactor: 0.28,
  },
};

export const PRINT_MATERIALS: Record<
  PrintMaterialId,
  {
    id: PrintMaterialId;
    label: string;
    density: number;
    pricePerKg: number;
    note: string;
  }
> = {
  PLA: {
    id: "PLA",
    label: "PLA",
    density: 1.24,
    pricePerKg: 85000,
    note: "Ideal para figuras, decoración y uso general",
  },
  PETG: {
    id: "PETG",
    label: "PETG",
    density: 1.27,
    pricePerKg: 105000,
    note: "Mayor resistencia térmica y mecánica",
  },
  TPU: {
    id: "TPU",
    label: "TPU Flexible",
    density: 1.21,
    pricePerKg: 135000,
    note: "Material flexible tipo caucho",
  },
};

export const FILAMENT_COLORS = [
  { name: "Negro Mate", hex: "#1a1a1a" },
  { name: "Blanco Puro", hex: "#f5f5f5" },
  { name: "Rojo SnakeLab", hex: "#e62e2d" },
  { name: "Gris Titanio", hex: "#71717a" },
  { name: "Azul Cobalto", hex: "#2563eb" },
  { name: "Dorado Seda", hex: "#c4a35a" },
  { name: "Verde Neón", hex: "#22c55e" },
  { name: "Naranja", hex: "#f97316" },
];

export function computePartsCount(sizeCm: [number, number, number]): number {
  const [x, y, z] = sizeCm;
  return (
    Math.max(1, Math.ceil(x / BED_MAX_CM)) *
    Math.max(1, Math.ceil(y / BED_MAX_CM)) *
    Math.max(1, Math.ceil(z / BED_MAX_CM))
  );
}

export interface QuoteInput {
  volumeCm3: number;
  sizeCm: [number, number, number];
  profile: PrintProfileId;
  material: PrintMaterialId;
  colorsCount: number;
  quantity: number;
  allowParts: boolean;
}

export interface QuoteResult {
  grams: number;
  hours: number;
  partsCount: number;
  exceedsBed: boolean;
  exceedsMaxParts: boolean;
  unitPrice: number;
  discountPercent: number;
  totalPrice: number;
  assemblyFee: number;
  multicolorFee: number;
}

export function calculateQuote3D(input: QuoteInput): QuoteResult {
  const prof = PRINT_PROFILES[input.profile];
  const mat = PRINT_MATERIALS[input.material];
  const partsCount = computePartsCount(input.sizeCm);
  const maxDim = Math.max(...input.sizeCm);
  const exceedsBed = maxDim > BED_MAX_CM;
  const exceedsMaxParts = maxDim > PARTS_MAX_CM;

  // Estimate shell + infill material volume
  const effectiveVolume = Math.max(4, input.volumeCm3);
  const grams = Math.max(8, Math.round(effectiveVolume * mat.density * (0.28 + prof.infillFactor * 0.45)));
  const hours = Math.max(0.5, Number(((grams / 14) * prof.speedFactor).toFixed(1)));

  // Cost breakdown aligned with admin 3D calculator
  const materialCost = (grams / 1000) * mat.pricePerKg;
  const energyCost = hours * 300;
  const wearCost = hours * (1500000 / 8000);
  const laborCost = (15 / 60) * 15000;
  const baseCost = (materialCost + energyCost + wearCost + laborCost) * 1.1; // +10% failure margin

  const assemblyFee = input.allowParts && partsCount > 1 ? (partsCount - 1) * ASSEMBLY_FEE_PER_PART : 0;
  const multicolorFee = input.colorsCount > 1 ? (input.colorsCount - 1) * 4000 : 0;

  const rawUnit = baseCost * 1.55 * prof.priceMultiplier + assemblyFee + multicolorFee;
  const unitPrice = Math.max(10000, Math.round(rawUnit / 500) * 500);

  const qty = Math.max(1, input.quantity);
  const discountPercent = qty >= 50 ? 20 : qty >= 10 ? 10 : 0;
  const totalPrice = Math.round((unitPrice * qty * (1 - discountPercent / 100)) / 500) * 500;

  return {
    grams,
    hours,
    partsCount,
    exceedsBed,
    exceedsMaxParts,
    unitPrice,
    discountPercent,
    totalPrice,
    assemblyFee,
    multicolorFee,
  };
}
