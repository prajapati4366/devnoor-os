export interface BatchInfo {
  batchNo: string;
  quantity: number;
  packedDate: string;
  moistureContent: number; // e.g., 8.5%
  grade: 'A+' | 'A' | 'B';
}

export interface InventoryItem {
  sku: string;
  name: string;
  category: string;
  stock: number;
  minStock: number;
  unit: string;
  price: number; // Unit Cost in ₹
  lastUpdated: string;
  ownership: 'DEVNOOR' | 'Customer-Owned';
  customerName?: string; // Present only if Customer-Owned
  batches?: BatchInfo[];
}

/** Canonical stock ledger movement types (Phase 2 inventory integrity) */
export type StockMovementType =
  | 'PURCHASE_IN'
  | 'SALE_OUT'
  | 'PRODUCTION_CONSUMPTION'
  | 'PRODUCTION_OUTPUT'
  | 'BLENDING_CONSUMPTION'
  | 'BLENDING_OUTPUT'
  | 'GRINDING_DEV_RAW_OUT'
  | 'GRINDING_DEV_TAKE_IN'
  | 'MANUAL_IN'
  | 'MANUAL_OUT'
  | 'ADJUSTMENT';

export type StockReferenceType =
  | 'purchase'
  | 'sale'
  | 'production'
  | 'blending'
  | 'grinding'
  | 'manual'
  | 'adjustment';

export interface StockTransaction {
  id: string;
  date: string;
  timestamp?: string;
  sku: string;
  itemName: string;
  type: StockMovementType;
  quantity: number;
  unit: string;
  batchNo?: string;
  referenceId?: string;
  referenceType?: StockReferenceType;
  operator: string;
  notes?: string;
}

/** Result of a stock-affecting mutation */
export interface StockMutationResult {
  success: boolean;
  error?: string;
}

/** Phase 3 grinding job lifecycle states */
export type GrindingJobStatus =
  | 'PLANNED'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'RECONCILED'
  | 'CLOSED'
  | 'CANCELLED';

export interface GrindingJob {
  id: string;
  materialName: string; // e.g., "Guntur Red Chilli"
  customerName: string; // Company whose raw material is being processed (empty = internal DEVNOOR job)
  customerRawMaterialKg: number;
  devnoorRawMaterialAddedKg: number;
  totalRawMaterialInputKg: number;
  oilOrProcessAdditionKg: number; // Cotton seed oil or additive added
  totalPhysicalProcessInputKg: number;
  finalPowderOutputKg: number;
  actualProcessDifferenceKg: number; // totalPhysicalProcessInputKg - finalPowderOutputKg
  actualProcessDifferencePercent: number;
  devnoorFinalPowderTakeKg: number; // Actual take (manually entered, defaults to suggestion)
  customerFinalPowderOutputKg: number; // finalPowderOutputKg - devnoorFinalPowderTakeKg
  operator: string;
  status: GrindingJobStatus;
  date: string;
  sieveMeshSize?: string; // e.g., "60 Mesh", "80 Mesh"
  millTemperatureCelsius?: number; // e.g., 46
  includeOilInContribution?: boolean; // If true, include oilOrProcessAdditionKg in contribution ratio calculation
  // Service Charge & Billing
  grindingChargePerKg: number; // ₹ per kg of customer raw material processed
  grindingFeeTotal: number; // Total service fee = customerRawMaterialKg × grindingChargePerKg
  chargePaymentStatus: 'Unpaid' | 'Partial' | 'Paid' | 'N/A'; // 'N/A' when no customer charge applies
  chargeInvoiceId?: string; // Linked SalesInvoice ID (created at RECONCILED when fee > 0)
  /** Phase 3 — idempotency flags (duplicate protection) */
  devRawStockApplied?: boolean; // GRINDING_DEV_RAW_OUT applied exactly once at IN_PROGRESS
  devTakeStockApplied?: boolean; // GRINDING_DEV_TAKE_IN applied exactly once at RECONCILED
  serviceInvoiceCreated?: boolean; // Grinding service invoice created exactly once at RECONCILED
}

export type ProductionJobStatus =
  | 'PLANNED'
  | 'IN_PROGRESS'
  | 'PAUSED'
  | 'COMPLETED'
  | 'RECONCILED'
  | 'CLOSED'
  | 'CANCELLED';

export interface BomComponent {
  sku: string;
  itemName: string;
  quantityPerBatch: number;
  unit: string;
}

export interface BomDefinition {
  id: string;
  productSku: string;
  productName: string;
  outputUnit: string;
  standardBatchQty: number;
  components: BomComponent[];
}

export interface ProductionConsumption {
  sku: string;
  quantity: number;
  unit: string;
}

export interface ProductionJob {
  id: string;
  bomId: string;
  productSku: string;
  productName: string;
  plannedQuantity: number;
  actualGoodOutputQty: number;
  rejectedOutputQty: number;
  line: string;
  operator: string;
  status: ProductionJobStatus;
  actualConsumptions: ProductionConsumption[];
  stockPostingApplied?: boolean;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  reconciledAt?: string;
  closedAt?: string;
}


export type BlendingBatchStatus = 'PLANNED' | 'IN_PROGRESS' | 'COMPLETED' | 'RECONCILED' | 'CLOSED' | 'CANCELLED';

export interface BlendingIngredient {
  sku: string;
  itemName: string;
  plannedQuantity: number;
  actualQuantity: number;
  unit: string;
}

export interface BlendingBatch {
  id: string;
  outputSku: string;
  outputName: string;
  plannedOutputKg: number;
  actualOutputKg: number;
  ingredients: BlendingIngredient[];
  operator: string;
  status: BlendingBatchStatus;
  stockPostingApplied?: boolean;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  reconciledAt?: string;
  closedAt?: string;
}

export interface PurchaseLineItem {
  sku: string;
  itemName: string;
  quantity: number;
  unit: string;
  unitCost?: number;
}

export interface PurchaseBill {
  id: string;
  supplierName: string;
  date: string;
  totalAmount: number;
  paidAmount: number;
  balanceDue?: number;
  deliveryStatus: 'Received' | 'Pending' | 'In Transit';
  paymentStatus: 'Paid' | 'Unpaid' | 'Partial';
  stockReceiptApplied?: boolean;
  /** Explicit SKU quantities — required for stock inward when Received */
  lineItems: PurchaseLineItem[];
}

export interface PurchasePayment {
  id: string;
  purchaseId: string;
  supplierName: string;
  amount: number;
  paymentDate: string;
  paymentMethod: string;
  referenceNumber?: string;
  notes?: string;
  createdAt: string;
}

export interface SalesLineItem {
  sku: string;
  itemName: string;
  quantity: number;
  unit: string;
  unitPrice?: number;
}

export interface SalesInvoice {
  id: string;
  customerName: string;
  date: string;
  dueDate: string;
  totalAmount: number;
  paidAmount: number;
  balanceDue?: number;
  status: 'Paid' | 'Partial' | 'Unpaid' | 'Overdue';
  grindingJobId?: string;
  serviceDescription?: string;
  grindingQuantity?: number;
  ratePerKg?: number;
  /**
   * Explicit product lines for stock deduction.
   * Empty/undefined = service-only (e.g. grinding fee) — no finished-goods stock move.
   */
  lineItems?: SalesLineItem[];
}

export interface InvoicePayment {
  id: string;
  invoiceId: string;
  customerName: string;
  amount: number;
  paymentDate: string;
  paymentMethod: string;
  referenceNumber?: string;
  notes?: string;
  createdAt: string;
}

export interface ExpensePayment {
  id: string;
  expenseId: string;
  amount: number;
  paymentDate: string;
  paymentMethod: string;
  referenceNumber?: string;
  notes?: string;
  createdAt: string;
}

export interface ExpenseVoucher {
  id: string;
  category: string;
  description: string;
  date: string;
  amount: number;
  approvalStatus: 'Approved' | 'Pending' | 'Rejected';
  paidAmount: number;
  balanceDue: number;
  paymentStatus: 'Unpaid' | 'Partial' | 'Paid';
  createdAt: string;
}

export interface Customer {
  id: string;
  companyName: string;
  contactPerson: string;
  email: string;
  phone: string;
  totalOrderVolume: number;
  outstandingBalance: number;
  status: 'Active' | 'Inactive' | 'Suspended';
}

export interface Supplier {
  id: string;
  vendorName: string;
  segment: string;
  representative: string;
  email: string;
  accountsPayable: number;
  leadTime: number; // Days
  status: 'Preferred' | 'Active' | 'Under Review';
}


export type AuditModule = 'inventory'|'grinding'|'production'|'blending'|'sales'|'purchase'|'expenses'|'customers'|'suppliers';
export interface AuditEvent {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  module: AuditModule;
  recordId: string;
  summary: string;
  metadata?: Record<string, string | number | boolean>;
}

export interface SystemUser {
  id: string;
  name: string;
  role: string;
  status: 'Active' | 'Inactive';
  createdAt: string;
}


export type MasterType = 'paymentMethod' | 'inventoryCategory' | 'unit' | 'expenseCategory' | 'productionLine';
export interface MasterOption { id: string; type: MasterType; name: string; status: 'Active'|'Inactive'; createdAt: string; }
export interface CompanyProfile { companyName: string; displayName: string; gstin?: string; fssai?: string; phone?: string; email?: string; city?: string; state?: string; }
