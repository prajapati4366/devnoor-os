/**
 * DEVNOOR OS — localStorage persistence helpers
 *
 * Safe load/save for domain state arrays.
 * Corrupted or missing keys fall back to caller-provided initial data.
 * Phase 2: normalizes legacy shapes so existing saved data does not crash.
 */

import type {
  GrindingJob,
  GrindingJobStatus,
  PurchaseBill,
  SalesInvoice,
  StockMovementType,
  StockReferenceType,
  StockTransaction,
  InvoicePayment,
  PurchasePayment,
  ProductionJob,
  ProductionJobStatus,
  ExpenseVoucher,
  ExpensePayment,
  BlendingBatch,
  BlendingBatchStatus,
  AuditEvent,
  InventoryItem,
} from '../types';

export const STORAGE_KEYS = {
  inventory: 'devnoor_os_inventory',
  stockTransactions: 'devnoor_os_stock_transactions',
  grindingJobs: 'devnoor_os_grinding_jobs',
  productionJobs: 'devnoor_os_production_jobs',
  blendingBatches: 'devnoor_os_blending_batches',
  purchases: 'devnoor_os_purchases',
  sales: 'devnoor_os_sales',
  expenses: 'devnoor_os_expenses',
  customers: 'devnoor_os_customers',
  suppliers: 'devnoor_os_suppliers',
  payments: 'devnoor_os_payments',
  purchasePayments: 'devnoor_os_purchase_payments',
  expensePayments: 'devnoor_os_expense_payments',
  auditEvents: 'devnoor_os_audit_events',
  activeOperator: 'devnoor_os_active_operator',
  systemUsers: 'devnoor_os_system_users',
  masterOptions: 'devnoor_os_master_options',
  companyProfile: 'devnoor_os_company_profile',
} as const;


// Phase 17 — durability layer. The versioned snapshot is the authoritative recovery copy.
export const DURABLE_STATE_KEY = 'devnoor_os_durable_state_v1';
export const DURABLE_PREVIOUS_KEY = 'devnoor_os_durable_state_v1_previous';
let storageCorruption: string | null = null;
export function getStorageCorruption(): string | null { return storageCorruption; }
export function clearStorageCorruption(): void { storageCorruption = null; }

type DurableEnvelope = { system: 'DEVNOOR_OS'; schemaVersion: 1; committedAt: string; data: Record<string, unknown> };
function readDurableEnvelope(): DurableEnvelope | null {
  for (const snapshotKey of [DURABLE_STATE_KEY, DURABLE_PREVIOUS_KEY]) {
    const raw = localStorage.getItem(snapshotKey);
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw) as DurableEnvelope;
      if (parsed?.system === 'DEVNOOR_OS' && parsed.schemaVersion === 1 && parsed.data && typeof parsed.data === 'object') return parsed;
    } catch { /* try previous snapshot */ }
  }
  return null;
}
export function readDurableData(): Record<string, unknown> | null { return readDurableEnvelope()?.data || null; }
export function commitDurableState(data: Record<string, unknown>): boolean {
  if (storageCorruption) return false;
  try {
    const current = localStorage.getItem(DURABLE_STATE_KEY);
    const envelope: DurableEnvelope = { system: 'DEVNOOR_OS', schemaVersion: 1, committedAt: new Date().toISOString(), data };
    const serialized = JSON.stringify(envelope);
    // Full-size quota preflight: prove the browser can hold the exact next snapshot before rotating recovery state.
    const probe = 'devnoor_os_durable_preflight';
    localStorage.setItem(probe, serialized);
    localStorage.removeItem(probe);
    if (current) localStorage.setItem(DURABLE_PREVIOUS_KEY, current);
    localStorage.setItem(DURABLE_STATE_KEY, serialized);
    return true;
  } catch { return false; }
}

const VALID_MOVEMENT_TYPES = new Set<StockMovementType>([
  'PURCHASE_IN',
  'SALE_OUT',
  'PRODUCTION_CONSUMPTION',
  'PRODUCTION_OUTPUT',
  'BLENDING_CONSUMPTION',
  'BLENDING_OUTPUT',
  'GRINDING_DEV_RAW_OUT',
  'GRINDING_DEV_TAKE_IN',
  'MANUAL_IN',
  'MANUAL_OUT',
  'ADJUSTMENT',
]);

/** Map Phase-1 / legacy ledger labels → Phase-2 movement types */
function migrateLegacyMovementType(
  legacyType: string,
  referenceId?: string
): StockMovementType {
  switch (legacyType) {
    case 'PURCHASE_IN':
    case 'SALE_OUT':
    case 'PRODUCTION_CONSUMPTION':
    case 'PRODUCTION_OUTPUT':
    case 'BLENDING_CONSUMPTION':
    case 'BLENDING_OUTPUT':
    case 'GRINDING_DEV_RAW_OUT':
    case 'GRINDING_DEV_TAKE_IN':
    case 'MANUAL_IN':
    case 'MANUAL_OUT':
    case 'ADJUSTMENT':
      return legacyType;
    case 'Inward':
      return referenceId && String(referenceId).startsWith('BILL')
        ? 'PURCHASE_IN'
        : 'MANUAL_IN';
    case 'Outward':
      return referenceId && (String(referenceId).startsWith('INV') || String(referenceId).startsWith('GRD-INV'))
        ? 'SALE_OUT'
        : 'MANUAL_OUT';
    case 'Adjustment':
      return 'ADJUSTMENT';
    case 'Production Consume':
      return 'PRODUCTION_CONSUMPTION';
    case 'Production Yield':
      return 'PRODUCTION_OUTPUT';
    case 'Grinding Input':
      return 'GRINDING_DEV_RAW_OUT';
    case 'Grinding Take-Back':
    case 'Grinding Output':
      return 'GRINDING_DEV_TAKE_IN';
    default:
      return 'ADJUSTMENT';
  }
}

function inferReferenceType(
  type: StockMovementType,
  existing?: string
): StockReferenceType | undefined {
  if (
    existing === 'purchase' ||
    existing === 'sale' ||
    existing === 'production' ||
    existing === 'blending' ||
    existing === 'grinding' ||
    existing === 'manual' ||
    existing === 'adjustment'
  ) {
    return existing;
  }
  switch (type) {
    case 'PURCHASE_IN':
      return 'purchase';
    case 'SALE_OUT':
      return 'sale';
    case 'PRODUCTION_CONSUMPTION':
    case 'PRODUCTION_OUTPUT':
      return 'production';
    case 'BLENDING_CONSUMPTION':
    case 'BLENDING_OUTPUT':
      return 'blending';
    case 'GRINDING_DEV_RAW_OUT':
    case 'GRINDING_DEV_TAKE_IN':
      return 'grinding';
    case 'ADJUSTMENT':
      return 'adjustment';
    case 'MANUAL_IN':
    case 'MANUAL_OUT':
      return 'manual';
    default:
      return undefined;
  }
}

/**
 * Normalize a single stock transaction from storage (legacy or current).
 * Returns null if the record is unusable.
 */

/** Phase 15: normalize inventory before it enters runtime state. */
export function normalizeInventoryItem(raw: unknown): InventoryItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const sku = typeof r.sku === 'string' ? r.sku.trim().toUpperCase() : '';
  const name = typeof r.name === 'string' ? r.name.trim() : '';
  const stock = Number(r.stock);
  const minStock = Number(r.minStock);
  const price = Number(r.price);
  if (!sku || !name || !Number.isFinite(stock) || stock < 0 || !Number.isFinite(minStock) || minStock < 0 || !Number.isFinite(price) || price < 0) return null;
  const ownership = r.ownership === 'Customer-Owned' ? 'Customer-Owned' : 'DEVNOOR';
  return {
    sku, name,
    category: typeof r.category === 'string' && r.category.trim() ? r.category : 'Raw Spices',
    stock, minStock,
    unit: typeof r.unit === 'string' && r.unit.trim() ? r.unit : 'kg',
    price,
    lastUpdated: typeof r.lastUpdated === 'string' ? r.lastUpdated : new Date().toISOString().split('T')[0],
    ownership,
    customerName: ownership === 'Customer-Owned' && typeof r.customerName === 'string' ? r.customerName : undefined,
    batches: Array.isArray(r.batches) ? r.batches as InventoryItem['batches'] : undefined,
  };
}

export function normalizeStockTransaction(raw: unknown): StockTransaction | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.sku !== 'string' || typeof r.id !== 'string') return null;

  const referenceId = typeof r.referenceId === 'string' ? r.referenceId : undefined;
  const type = migrateLegacyMovementType(
    typeof r.type === 'string' ? r.type : 'ADJUSTMENT',
    referenceId
  );

  if (!VALID_MOVEMENT_TYPES.has(type)) return null;

  const quantity = Number(r.quantity);
  if (!Number.isFinite(quantity)) return null;

  return {
    id: r.id,
    date: typeof r.date === 'string' ? r.date : new Date().toISOString().split('T')[0],
    timestamp: typeof r.timestamp === 'string' ? r.timestamp : undefined,
    sku: r.sku,
    itemName: typeof r.itemName === 'string' ? r.itemName : r.sku,
    type,
    quantity: Math.abs(quantity),
    unit: typeof r.unit === 'string' ? r.unit : 'kg',
    batchNo: typeof r.batchNo === 'string' ? r.batchNo : undefined,
    referenceId,
    referenceType: inferReferenceType(type, typeof r.referenceType === 'string' ? r.referenceType : undefined),
    operator: typeof r.operator === 'string' ? r.operator : 'Unknown',
    notes: typeof r.notes === 'string' ? r.notes : undefined,
  };
}

export function normalizePurchaseBill(raw: unknown): PurchaseBill | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || typeof r.supplierName !== 'string') return null;

  const lineItemsRaw = Array.isArray(r.lineItems) ? r.lineItems : [];
  const lineItems = lineItemsRaw
    .filter((li): li is Record<string, unknown> => !!li && typeof li === 'object')
    .map((li) => ({
      sku: typeof li.sku === 'string' ? li.sku : '',
      itemName: typeof li.itemName === 'string' ? li.itemName : '',
      quantity: Number(li.quantity) || 0,
      unit: typeof li.unit === 'string' ? li.unit : 'kg',
      unitCost: li.unitCost !== undefined ? Number(li.unitCost) : undefined,
    }))
    .filter((li) => li.sku && li.quantity > 0);

  const totalAmount = Math.round((Number(r.totalAmount) || 0) * 100) / 100;
  
  // Normalization logic: infer paidAmount and balanceDue safely without inventing data
  let paidAmount = r.paidAmount !== undefined ? Number(r.paidAmount) : undefined;
  if (paidAmount === undefined) {
    if (r.paymentStatus === 'Paid') {
      paidAmount = totalAmount;
    } else if (r.paymentStatus === 'Unpaid') {
      paidAmount = 0;
    } else if (r.paymentStatus === 'Partial') {
      // MANDATORY CORRECTION: Preserve monetary uncertainty safely for legacy Partial
      // paidAmount = 0, balanceDue = totalAmount. Do NOT invent a 50% paid amount.
      // Normalization note: legacy Partial status without monetary evidence cannot reconstruct historical payment amounts.
      paidAmount = 0;
    } else {
      paidAmount = 0;
    }
  }
  if (!Number.isFinite(paidAmount) || paidAmount < 0 || paidAmount > totalAmount) return null;
  paidAmount = Math.round(paidAmount * 100) / 100;

  let balanceDue = r.balanceDue !== undefined ? Number(r.balanceDue) : (totalAmount - paidAmount);
  if (!Number.isFinite(balanceDue) || balanceDue < 0 || balanceDue > totalAmount) return null;
  balanceDue = Math.round(balanceDue * 100) / 100;

  // Recalculate payment status strictly from monetary values
  let paymentStatus: PurchaseBill['paymentStatus'] = 'Unpaid';
  if (paidAmount === 0) {
    paymentStatus = 'Unpaid';
  } else if (balanceDue <= 0) {
    paymentStatus = 'Paid';
  } else {
    paymentStatus = 'Partial';
  }

  const deliveryStatus =
    r.deliveryStatus === 'Received' || r.deliveryStatus === 'Pending' || r.deliveryStatus === 'In Transit'
      ? (r.deliveryStatus as PurchaseBill['deliveryStatus'])
      : 'Pending';

  // For legacy purchases with deliveryStatus = Received, stockReceiptApplied maps to true to prevent stock replay.
  // Do NOT generate new PURCHASE_IN ledger transactions.
  const stockReceiptApplied = r.stockReceiptApplied !== undefined
    ? r.stockReceiptApplied === true
    : (deliveryStatus === 'Received');

  return {
    id: r.id,
    supplierName: r.supplierName,
    date: typeof r.date === 'string' ? r.date : new Date().toISOString().split('T')[0],
    totalAmount,
    paidAmount,
    balanceDue,
    deliveryStatus,
    paymentStatus,
    stockReceiptApplied,
    lineItems,
  };
}

export function normalizePurchasePayment(raw: unknown): PurchasePayment | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || typeof r.purchaseId !== 'string' || typeof r.supplierName !== 'string') return null;
  const amount = Number(r.amount);
  if (!Number.isFinite(amount) || amount <= 0) return null;

  return {
    id: r.id,
    purchaseId: r.purchaseId,
    supplierName: r.supplierName,
    amount: Math.round(amount * 100) / 100,
    paymentDate: typeof r.paymentDate === 'string' ? r.paymentDate : new Date().toISOString().split('T')[0],
    paymentMethod: typeof r.paymentMethod === 'string' ? r.paymentMethod : 'Cash',
    referenceNumber: typeof r.referenceNumber === 'string' ? r.referenceNumber : undefined,
    notes: typeof r.notes === 'string' ? r.notes : undefined,
    createdAt: typeof r.createdAt === 'string' ? r.createdAt : new Date().toISOString(),
  };
}



const VALID_BLENDING_STATUSES = new Set<BlendingBatchStatus>(['PLANNED','IN_PROGRESS','COMPLETED','RECONCILED','CLOSED','CANCELLED']);
export function normalizeBlendingBatch(raw: unknown): BlendingBatch | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || typeof r.outputSku !== 'string' || typeof r.outputName !== 'string') return null;
  const status = VALID_BLENDING_STATUSES.has(r.status as BlendingBatchStatus) ? r.status as BlendingBatchStatus : 'PLANNED';
  return {
    id: r.id, outputSku: r.outputSku, outputName: r.outputName,
    plannedOutputKg: Number(r.plannedOutputKg) || 0, actualOutputKg: Number(r.actualOutputKg) || 0,
    ingredients: Array.isArray(r.ingredients) ? r.ingredients.map((v) => { const x=v as Record<string,unknown>; return { sku:String(x.sku||''), itemName:String(x.itemName||''), plannedQuantity:Number(x.plannedQuantity)||0, actualQuantity:Number(x.actualQuantity)||0, unit:String(x.unit||'kg') }; }).filter((x)=>x.sku) : [],
    operator: typeof r.operator === 'string' ? r.operator : 'Unknown', status,
    stockPostingApplied: r.stockPostingApplied === true || status === 'RECONCILED' || status === 'CLOSED',
    createdAt: typeof r.createdAt === 'string' ? r.createdAt : new Date().toISOString(),
    startedAt: typeof r.startedAt === 'string' ? r.startedAt : undefined, completedAt: typeof r.completedAt === 'string' ? r.completedAt : undefined, reconciledAt: typeof r.reconciledAt === 'string' ? r.reconciledAt : undefined, closedAt: typeof r.closedAt === 'string' ? r.closedAt : undefined,
  };
}

const VALID_PRODUCTION_STATUSES = new Set<ProductionJobStatus>([
  'PLANNED', 'IN_PROGRESS', 'PAUSED', 'COMPLETED', 'RECONCILED', 'CLOSED', 'CANCELLED',
]);

/** Phase 6 production migration. Legacy Completed jobs are treated as already posted. */
export function normalizeProductionJob(raw: unknown): ProductionJob | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || typeof r.productName !== 'string') return null;
  const legacyStatus = typeof r.status === 'string' ? r.status : 'Scheduled';
  const status: ProductionJobStatus = legacyStatus === 'Scheduled' ? 'PLANNED'
    : legacyStatus === 'Running' ? 'IN_PROGRESS'
    : legacyStatus === 'Paused' ? 'PAUSED'
    : legacyStatus === 'Completed' ? 'RECONCILED'
    : VALID_PRODUCTION_STATUSES.has(legacyStatus as ProductionJobStatus) ? legacyStatus as ProductionJobStatus
    : 'PLANNED';
  const legacyQty = Number(r.quantity) || 0;
  const plannedQuantity = Number(r.plannedQuantity) || legacyQty;
  const isChilli = r.productName.toLowerCase().includes('chilli');
  const isTurmeric = r.productName.toLowerCase().includes('turmeric');
  const fallbackBomId = isChilli ? 'BOM-CHILLI-250G' : isTurmeric ? 'BOM-TURMERIC-100G' : '';
  const fallbackSku = isChilli ? 'FIN-SP-002' : isTurmeric ? 'FIN-SP-001' : '';
  return {
    id: r.id,
    bomId: typeof r.bomId === 'string' ? r.bomId : fallbackBomId,
    productSku: typeof r.productSku === 'string' ? r.productSku : fallbackSku,
    productName: r.productName,
    plannedQuantity,
    actualGoodOutputQty: Number(r.actualGoodOutputQty) || (status === 'RECONCILED' || status === 'CLOSED' ? legacyQty : 0),
    rejectedOutputQty: Number(r.rejectedOutputQty) || 0,
    line: typeof r.line === 'string' ? r.line : '',
    operator: typeof r.operator === 'string' ? r.operator : 'Unknown',
    status,
    actualConsumptions: Array.isArray(r.actualConsumptions) ? r.actualConsumptions.map((c) => {
      const x = c as Record<string, unknown>;
      return { sku: String(x.sku || ''), quantity: Number(x.quantity) || 0, unit: String(x.unit || '') };
    }).filter((c) => c.sku && c.quantity > 0) : [],
    stockPostingApplied: r.stockPostingApplied === true || legacyStatus === 'Completed' || status === 'RECONCILED' || status === 'CLOSED',
    createdAt: typeof r.createdAt === 'string' ? r.createdAt : new Date().toISOString(),
    startedAt: typeof r.startedAt === 'string' ? r.startedAt : undefined,
    completedAt: typeof r.completedAt === 'string' ? r.completedAt : undefined,
    reconciledAt: typeof r.reconciledAt === 'string' ? r.reconciledAt : undefined,
    closedAt: typeof r.closedAt === 'string' ? r.closedAt : undefined,
  };
}

const VALID_GRINDING_STATUSES = new Set<GrindingJobStatus>([
  'PLANNED',
  'IN_PROGRESS',
  'COMPLETED',
  'RECONCILED',
  'CLOSED',
  'CANCELLED',
]);

/** Map Phase-2 legacy grinding statuses → Phase-3 lifecycle (no inventory replay) */
function migrateLegacyGrindingStatus(rawStatus: string): GrindingJobStatus {
  switch (rawStatus) {
    case 'PLANNED':
    case 'IN_PROGRESS':
    case 'COMPLETED':
    case 'RECONCILED':
    case 'CLOSED':
    case 'CANCELLED':
      return rawStatus;
    case 'Processing':
      return 'IN_PROGRESS';
    case 'Completed':
      return 'RECONCILED';
    case 'Alert':
      return 'IN_PROGRESS';
    default:
      return 'PLANNED';
  }
}

/**
 * Normalize a grinding job from storage (legacy or Phase 3).
 * Sets idempotency flags for legacy Completed jobs so transitions never replay stock/invoices.
 */
export function normalizeGrindingJob(raw: unknown): GrindingJob | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || typeof r.materialName !== 'string') return null;

  const legacyStatus = typeof r.status === 'string' ? r.status : 'PLANNED';
  const status = migrateLegacyGrindingStatus(legacyStatus);
  const wasLegacyCompleted = legacyStatus === 'Completed';

  const devnoorFinalPowderTakeKg = Number(r.devnoorFinalPowderTakeKg) || 0;
  const chargeInvoiceId = typeof r.chargeInvoiceId === 'string' ? r.chargeInvoiceId : undefined;
  const grindingFeeTotal = Number(r.grindingFeeTotal) || 0;

  const devRawStockApplied =
    r.devRawStockApplied === true ||
    wasLegacyCompleted ||
    status === 'IN_PROGRESS' ||
    status === 'COMPLETED' ||
    status === 'RECONCILED' ||
    status === 'CLOSED';

  const devTakeStockApplied =
    r.devTakeStockApplied === true ||
    (wasLegacyCompleted && devnoorFinalPowderTakeKg > 0) ||
    ((status === 'RECONCILED' || status === 'CLOSED') && devnoorFinalPowderTakeKg > 0);

  const serviceInvoiceCreated =
    r.serviceInvoiceCreated === true ||
    (wasLegacyCompleted && !!chargeInvoiceId && grindingFeeTotal > 0) ||
    ((status === 'RECONCILED' || status === 'CLOSED') && !!chargeInvoiceId);

  const chargePaymentStatus =
    r.chargePaymentStatus === 'Unpaid' ||
    r.chargePaymentStatus === 'Partial' ||
    r.chargePaymentStatus === 'Paid' ||
    r.chargePaymentStatus === 'N/A'
      ? r.chargePaymentStatus
      : grindingFeeTotal > 0 && (status === 'RECONCILED' || status === 'CLOSED')
        ? 'Unpaid'
        : 'N/A';

  if (!VALID_GRINDING_STATUSES.has(status)) return null;

  return {
    id: r.id,
    materialName: r.materialName,
    customerName: typeof r.customerName === 'string' ? r.customerName : '',
    customerRawMaterialKg: Number(r.customerRawMaterialKg) || 0,
    devnoorRawMaterialAddedKg: Number(r.devnoorRawMaterialAddedKg) || 0,
    totalRawMaterialInputKg: Number(r.totalRawMaterialInputKg) || 0,
    oilOrProcessAdditionKg: Number(r.oilOrProcessAdditionKg) || 0,
    totalPhysicalProcessInputKg: Number(r.totalPhysicalProcessInputKg) || 0,
    finalPowderOutputKg: Number(r.finalPowderOutputKg) || 0,
    actualProcessDifferenceKg: Number(r.actualProcessDifferenceKg) || 0,
    actualProcessDifferencePercent: Number(r.actualProcessDifferencePercent) || 0,
    devnoorFinalPowderTakeKg,
    customerFinalPowderOutputKg: Number(r.customerFinalPowderOutputKg) || 0,
    operator: typeof r.operator === 'string' ? r.operator : 'Unknown',
    status,
    date: typeof r.date === 'string' ? r.date : new Date().toISOString().split('T')[0],
    sieveMeshSize: typeof r.sieveMeshSize === 'string' ? r.sieveMeshSize : undefined,
    millTemperatureCelsius:
      r.millTemperatureCelsius !== undefined ? Number(r.millTemperatureCelsius) : undefined,
    includeOilInContribution: r.includeOilInContribution === true,
    grindingChargePerKg: Number(r.grindingChargePerKg) || 0,
    grindingFeeTotal,
    chargePaymentStatus,
    chargeInvoiceId,
    devRawStockApplied,
    devTakeStockApplied,
    serviceInvoiceCreated,
  };
}

export function normalizeSalesInvoice(raw: unknown): SalesInvoice | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || typeof r.customerName !== 'string') return null;

  const lineItemsRaw = Array.isArray(r.lineItems) ? r.lineItems : [];
  const lineItems = lineItemsRaw
    .filter((li): li is Record<string, unknown> => !!li && typeof li === 'object')
    .map((li) => ({
      sku: typeof li.sku === 'string' ? li.sku : '',
      itemName: typeof li.itemName === 'string' ? li.itemName : '',
      quantity: Number(li.quantity) || 0,
      unit: typeof li.unit === 'string' ? li.unit : 'packets',
      unitPrice: li.unitPrice !== undefined ? Number(li.unitPrice) : undefined,
    }))
    .filter((li) => li.sku && li.quantity > 0);

  const rawTotalAmount = Number(r.totalAmount);
  if (!Number.isFinite(rawTotalAmount) || rawTotalAmount < 0) return null;
  const totalAmount = Math.round(rawTotalAmount * 100) / 100;
  
  // paidAmount missing -> infer safely from existing status/balance data where possible
  let paidAmount = r.paidAmount !== undefined ? Number(r.paidAmount) : undefined;
  if (paidAmount === undefined) {
    if (r.status === 'Paid') {
      paidAmount = totalAmount;
    } else if (r.status === 'Unpaid') {
      paidAmount = 0;
    } else {
      const bal = r.balanceDue !== undefined ? Number(r.balanceDue) : undefined;
      if (bal !== undefined) {
        paidAmount = Math.max(0, totalAmount - bal);
      } else {
        paidAmount = 0;
      }
    }
  }
  if (!Number.isFinite(paidAmount) || paidAmount < 0 || paidAmount > totalAmount) return null;
  paidAmount = Math.round(paidAmount * 100) / 100;

  // balanceDue missing -> totalAmount - paidAmount
  let balanceDue = r.balanceDue !== undefined ? Number(r.balanceDue) : (totalAmount - paidAmount);
  if (!Number.isFinite(balanceDue) || balanceDue < 0 || balanceDue > totalAmount) return null;
  balanceDue = Math.round(balanceDue * 100) / 100;

  // status must be recalculated from monetary values.
  let status: SalesInvoice['status'] = 'Unpaid';
  if (paidAmount === 0) {
    status = 'Unpaid';
  } else if (balanceDue <= 0) {
    status = 'Paid';
  } else {
    status = 'Partial';
  }

  return {
    id: r.id,
    customerName: r.customerName,
    date: typeof r.date === 'string' ? r.date : new Date().toISOString().split('T')[0],
    dueDate: typeof r.dueDate === 'string' ? r.dueDate : typeof r.date === 'string' ? r.date : new Date().toISOString().split('T')[0],
    totalAmount,
    paidAmount,
    balanceDue,
    status,
    grindingJobId: typeof r.grindingJobId === 'string' ? r.grindingJobId : undefined,
    serviceDescription: typeof r.serviceDescription === 'string' ? r.serviceDescription : undefined,
    grindingQuantity: r.grindingQuantity !== undefined ? Number(r.grindingQuantity) : undefined,
    ratePerKg: r.ratePerKg !== undefined ? Number(r.ratePerKg) : undefined,
    lineItems: lineItems.length > 0 ? lineItems : [],
  };
}

export function normalizeInvoicePayment(raw: unknown): InvoicePayment | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || typeof r.invoiceId !== 'string' || typeof r.customerName !== 'string') return null;
  const amount = Number(r.amount);
  if (!Number.isFinite(amount) || amount <= 0) return null;

  return {
    id: r.id,
    invoiceId: r.invoiceId,
    customerName: r.customerName,
    amount: Math.round(amount * 100) / 100,
    paymentDate: typeof r.paymentDate === 'string' ? r.paymentDate : new Date().toISOString().split('T')[0],
    paymentMethod: typeof r.paymentMethod === 'string' ? r.paymentMethod : 'Cash',
    referenceNumber: typeof r.referenceNumber === 'string' ? r.referenceNumber : undefined,
    notes: typeof r.notes === 'string' ? r.notes : undefined,
    createdAt: typeof r.createdAt === 'string' ? r.createdAt : new Date().toISOString(),
  };
}

/**
 * Load a JSON array from localStorage.
 * Returns fallback if missing, invalid JSON, or not an array.
 * Optional `normalize` maps each element; nulls are dropped.
 */
export function loadFromStorage<T>(
  key: string,
  fallback: T[],
  normalize?: (raw: unknown) => T | null
): T[] {
  try {
    const durable = readDurableEnvelope();
    const durableValue = durable?.data?.[key];
    const raw = localStorage.getItem(key);
    if (durableValue !== undefined) {
      if (!Array.isArray(durableValue)) { storageCorruption = `Durable dataset ${key} is invalid.`; return fallback; }
      const parsed: unknown[] = durableValue;
      if (!normalize) return parsed as T[];
      const normalized = parsed.map((item) => normalize(item)).filter((item): item is T => item !== null);
      if (normalized.length !== parsed.length) storageCorruption = `Durable dataset ${key} contains invalid records.`;
      return normalized;
    }
    if (raw === null) return fallback;
    let parsed: unknown;
    try { parsed = JSON.parse(raw); } catch { storageCorruption = `Persisted dataset ${key} contains invalid JSON.`; return fallback; }
    if (!Array.isArray(parsed)) { storageCorruption = `Persisted dataset ${key} has the wrong shape.`; return fallback; }
    if (!normalize) {
      return parsed as T[];
    }
    const normalized = parsed.map((item) => normalize(item)).filter((item): item is T => item !== null);
    if (normalized.length !== parsed.length) storageCorruption = `Persisted dataset ${key} contains invalid records.`;
    return normalized;
  } catch {
    storageCorruption = `Unexpected storage read failure for ${key}.`;
    return fallback;
  }
}

/**
 * Persist a value as JSON to localStorage.
 * Failures are swallowed so UI/business logic never crashes on quota/privacy errors.
 */
export function saveToStorage<T>(key: string, value: T): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}


export function normalizeExpenseVoucher(raw: unknown): ExpenseVoucher | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || typeof r.description !== 'string') return null;
  const amount = Math.round((Number(r.amount) || 0) * 100) / 100;
  if (amount <= 0) return null;
  const legacyStatus = typeof r.status === 'string' ? r.status : undefined;
  const approvalStatus = r.approvalStatus === 'Approved' || r.approvalStatus === 'Pending' || r.approvalStatus === 'Rejected'
    ? r.approvalStatus : legacyStatus === 'Approved' || legacyStatus === 'Rejected' ? legacyStatus : 'Pending';
  const explicitPaid = Number(r.paidAmount);
  const legacyApprovedPaid = r.paymentStatus === undefined && legacyStatus === 'Approved';
  const paidAmount = Math.min(amount, Math.max(0, Number.isFinite(explicitPaid) ? explicitPaid : (legacyApprovedPaid ? amount : 0)));
  const balanceDue = Math.round((amount - paidAmount) * 100) / 100;
  const paymentStatus: ExpenseVoucher['paymentStatus'] = balanceDue === 0 ? 'Paid' : paidAmount > 0 ? 'Partial' : 'Unpaid';
  const category = typeof r.category === 'string' ? r.category as ExpenseVoucher['category'] : 'Other';
  return { id: r.id, category, description: r.description, date: typeof r.date === 'string' ? r.date : new Date().toISOString().split('T')[0], amount, approvalStatus, paidAmount, balanceDue, paymentStatus, createdAt: typeof r.createdAt === 'string' ? r.createdAt : new Date().toISOString() };
}

export function normalizeExpensePayment(raw: unknown): ExpensePayment | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const amount = Math.round((Number(r.amount) || 0) * 100) / 100;
  if (typeof r.id !== 'string' || typeof r.expenseId !== 'string' || amount <= 0) return null;
  return { id: r.id, expenseId: r.expenseId, amount, paymentDate: typeof r.paymentDate === 'string' ? r.paymentDate : new Date().toISOString().split('T')[0], paymentMethod: typeof r.paymentMethod === 'string' ? r.paymentMethod : 'Unknown', referenceNumber: typeof r.referenceNumber === 'string' ? r.referenceNumber : undefined, notes: typeof r.notes === 'string' ? r.notes : undefined, createdAt: typeof r.createdAt === 'string' ? r.createdAt : new Date().toISOString() };
}

export function normalizeAuditEvent(value: unknown): AuditEvent | null {
  if (!value || typeof value !== 'object') return null;
  const e = value as Partial<AuditEvent>;
  if (!e.id || !e.timestamp || !e.actor || !e.action || !e.module || !e.recordId || !e.summary) return null;
  return e as AuditEvent;
}
