import React, { createContext, useState, useContext, useEffect, useRef } from 'react';
import { useAuth } from './AuthContext';
import { dataMode } from '../lib/backend/config';
import { supabase } from '../lib/backend/supabase';
import type { 
  InventoryItem, 
  GrindingJob, 
  ProductionJob, 
  PurchaseBill, 
  SalesInvoice, 
  ExpenseVoucher, 
  Customer, 
  Supplier, 
  StockTransaction,
  StockMovementType,
  StockReferenceType,
  StockMutationResult,
  InvoicePayment,
  PurchasePayment,
  BomDefinition,
  ProductionConsumption,
  ExpensePayment,
  BlendingBatch,
  BlendingIngredient,
  AuditEvent,
  AuditModule,
  SystemUser,
  MasterOption,
  MasterType,
  CompanyProfile
} from '../types';
import {
  STORAGE_KEYS,
  loadFromStorage,
  saveToStorage,
  normalizeStockTransaction,
  normalizePurchaseBill,
  normalizeSalesInvoice,
  normalizeGrindingJob,
  normalizeInvoicePayment,
  normalizePurchasePayment,
  normalizeProductionJob,
  normalizeBlendingBatch,
  normalizeExpenseVoucher,
  normalizeExpensePayment,
  normalizeAuditEvent,
  normalizeInventoryItem,
  commitDurableState,
  getStorageCorruption,
} from '../utils/persistence';

interface PendingStockMove {
  sku: string;
  /** Signed delta: positive = stock in, negative = stock out */
  qty: number;
  type: StockMovementType;
  operator: string;
  referenceId?: string;
  referenceType?: StockReferenceType;
  notes?: string;
}

interface AppContextType {
  inventory: InventoryItem[];
  grindingJobs: GrindingJob[];
  productionJobs: ProductionJob[];
  blendingBatches: BlendingBatch[];
  bomDefinitions: BomDefinition[];
  purchases: PurchaseBill[];
  sales: SalesInvoice[];
  payments: InvoicePayment[];
  purchasePayments: PurchasePayment[];
  expenses: ExpenseVoucher[];
  expensePayments: ExpensePayment[];
  customers: Customer[];
  suppliers: Supplier[];
  transactions: StockTransaction[];
  auditEvents: AuditEvent[];
  activeOperator: string;
  systemUsers: SystemUser[];
  masterOptions: MasterOption[];
  companyProfile: CompanyProfile;
  storageHealthy: boolean;
  persistenceError: string | null;
  activeMasterOptions: (type: MasterType) => MasterOption[];
  addMasterOption: (type: MasterType, name: string) => StockMutationResult;
  updateMasterOptionStatus: (id: string, status: 'Active'|'Inactive') => StockMutationResult;
  updateCompanyProfile: (profile: CompanyProfile) => StockMutationResult;
  setActiveOperator: (operator: string) => void;
  addSystemUser: (user: SystemUser) => StockMutationResult;
  updateSystemUser: (id: string, updates: Pick<SystemUser, 'name'|'role'|'status'>) => StockMutationResult;
  
  addInventoryItem: (item: InventoryItem) => StockMutationResult;
  adjustStock: (
    sku: string, 
    qty: number, 
    type: StockMovementType, 
    operator: string, 
    referenceId?: string, 
    notes?: string,
    referenceType?: StockReferenceType
  ) => StockMutationResult;
  addGrindingJob: (job: GrindingJob) => StockMutationResult;
  startGrindingJob: (jobId: string) => StockMutationResult;
  completeGrindingJob: (
    jobId: string,
    data: {
      finalPowderOutputKg: number;
      millTemperatureCelsius?: number;
      sieveMeshSize?: string;
    }
  ) => StockMutationResult;
  reconcileGrindingJob: (
    jobId: string,
    data: {
      devnoorFinalPowderTakeKg: number;
      includeOilInContribution?: boolean;
      grindingChargePerKg?: number;
    }
  ) => StockMutationResult;
  closeGrindingJob: (jobId: string) => StockMutationResult;
  cancelGrindingJob: (jobId: string) => StockMutationResult;
  addProductionJob: (job: ProductionJob) => StockMutationResult;
  startProductionJob: (jobId: string) => StockMutationResult;
  pauseProductionJob: (jobId: string) => StockMutationResult;
  resumeProductionJob: (jobId: string) => StockMutationResult;
  completeProductionJob: (jobId: string, data: { actualGoodOutputQty: number; rejectedOutputQty: number; actualConsumptions: ProductionConsumption[]; }) => StockMutationResult;
  reconcileProductionJob: (jobId: string) => StockMutationResult;
  closeProductionJob: (jobId: string) => StockMutationResult;
  cancelProductionJob: (jobId: string) => StockMutationResult;
  addBlendingBatch: (batch: BlendingBatch) => StockMutationResult;
  startBlendingBatch: (batchId: string) => StockMutationResult;
  completeBlendingBatch: (batchId: string, data: { actualOutputKg: number; ingredients: BlendingIngredient[] }) => StockMutationResult;
  reconcileBlendingBatch: (batchId: string) => StockMutationResult;
  closeBlendingBatch: (batchId: string) => StockMutationResult;
  cancelBlendingBatch: (batchId: string) => StockMutationResult;
  addPurchaseBill: (bill: PurchaseBill) => StockMutationResult;
  receivePurchaseItems: (purchaseId: string, operator: string) => StockMutationResult;
  recordPurchasePayment: (purchaseId: string, amount: number, metadata: { id: string; paymentDate: string; paymentMethod: string; referenceNumber?: string; notes?: string; }) => StockMutationResult;
  addSalesInvoice: (invoice: SalesInvoice) => StockMutationResult;
  recordInvoicePayment: (
    invoiceId: string,
    amount: number,
    metadata: {
      id: string;
      paymentDate: string;
      paymentMethod: string;
      referenceNumber?: string;
      notes?: string;
    }
  ) => StockMutationResult;
  addExpense: (expense: ExpenseVoucher) => StockMutationResult;
  approveExpense: (expenseId: string) => StockMutationResult;
  rejectExpense: (expenseId: string) => StockMutationResult;
  recordExpensePayment: (expenseId: string, amount: number, metadata: { id: string; paymentDate: string; paymentMethod: string; referenceNumber?: string; notes?: string; }) => StockMutationResult;
  addCustomer: (customer: Customer) => Promise<StockMutationResult>;
  addSupplier: (supplier: Supplier) => StockMutationResult;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppContextProvider');
  }
  return context;
};

// Initial Mock Data representing DEVNOOR Masala Grinding & Manufacturing
const initialInventory: InventoryItem[] = [
  { 
    sku: 'RAW-SP-001', 
    name: 'Guntur Red Chilli (Whole)', 
    category: 'Raw Spices', 
    stock: 1500, 
    minStock: 500, 
    unit: 'kg', 
    price: 210.00, 
    lastUpdated: '2026-07-14', 
    ownership: 'DEVNOOR',
    batches: [
      { batchNo: 'B-GRC-01', quantity: 1000, packedDate: '2026-07-10', moistureContent: 9.2, grade: 'A' },
      { batchNo: 'B-GRC-02', quantity: 500, packedDate: '2026-07-12', moistureContent: 8.9, grade: 'A+' }
    ]
  },
  { 
    sku: 'RAW-SP-002', 
    name: 'Nizamabad Turmeric Finger', 
    category: 'Raw Spices', 
    stock: 1200, 
    minStock: 400, 
    unit: 'kg', 
    price: 145.00, 
    lastUpdated: '2026-07-13', 
    ownership: 'DEVNOOR',
    batches: [
      { batchNo: 'B-NTF-01', quantity: 1200, packedDate: '2026-07-08', moistureContent: 8.5, grade: 'A+' }
    ]
  },
  { 
    sku: 'RAW-SP-003', 
    name: 'Coriander Seeds (Whole)', 
    category: 'Raw Spices', 
    stock: 800, 
    minStock: 300, 
    unit: 'kg', 
    price: 125.00, 
    lastUpdated: '2026-07-14', 
    ownership: 'DEVNOOR',
    batches: [
      { batchNo: 'B-CS-01', quantity: 800, packedDate: '2026-07-05', moistureContent: 7.8, grade: 'A' }
    ]
  },
  { 
    sku: 'RAW-SP-004', 
    name: 'Cumin Seeds (Whole)', 
    category: 'Raw Spices', 
    stock: 350, 
    minStock: 250, 
    unit: 'kg', 
    price: 340.00, 
    lastUpdated: '2026-07-12', 
    ownership: 'DEVNOOR',
    batches: [
      { batchNo: 'B-CMS-01', quantity: 350, packedDate: '2026-07-06', moistureContent: 8.0, grade: 'A+' }
    ]
  },
  { 
    sku: 'RAW-SP-CUST-01', 
    name: 'Akshaya Turmeric (Deposit)', 
    category: 'Raw Spices', 
    stock: 250, 
    minStock: 0, 
    unit: 'kg', 
    price: 0, 
    lastUpdated: '2026-07-14', 
    ownership: 'Customer-Owned', 
    customerName: 'Akshaya Caterers' 
  },
  { 
    sku: 'RAW-SP-CUST-02', 
    name: 'Taj Whole Chilli (Deposit)', 
    category: 'Raw Spices', 
    stock: 500, 
    minStock: 0, 
    unit: 'kg', 
    price: 0, 
    lastUpdated: '2026-07-14', 
    ownership: 'Customer-Owned', 
    customerName: 'Taj Restaurant Group' 
  },
  { 
    sku: 'SEM-SP-001', 
    name: 'Guntur Chilli Powder (Bulk)', 
    category: 'Ground Powders', 
    stock: 450, 
    minStock: 200, 
    unit: 'kg', 
    price: 260.00, 
    lastUpdated: '2026-07-14', 
    ownership: 'DEVNOOR' 
  },
  { 
    sku: 'SEM-SP-002', 
    name: 'Nizamabad Turmeric Powder (Bulk)', 
    category: 'Ground Powders', 
    stock: 300, 
    minStock: 150, 
    unit: 'kg', 
    price: 185.00, 
    lastUpdated: '2026-07-14', 
    ownership: 'DEVNOOR' 
  },
  { 
    sku: 'SEM-SP-003', 
    name: 'Coriander Powder (Bulk)', 
    category: 'Ground Powders', 
    stock: 200, 
    minStock: 100, 
    unit: 'kg', 
    price: 160.00, 
    lastUpdated: '2026-07-14', 
    ownership: 'DEVNOOR' 
  },
  { 
    sku: 'OIL-ADD-001', 
    name: 'Refined Cotton Seed Oil', 
    category: 'Processing Materials', 
    stock: 120, 
    minStock: 50, 
    unit: 'L', 
    price: 135.00, 
    lastUpdated: '2026-07-14', 
    ownership: 'DEVNOOR' 
  },
  { 
    sku: 'OIL-ADD-002', 
    name: 'Iodized Powdered Salt', 
    category: 'Processing Materials', 
    stock: 250, 
    minStock: 50, 
    unit: 'kg', 
    price: 18.00, 
    lastUpdated: '2026-07-10', 
    ownership: 'DEVNOOR' 
  },
  { 
    sku: 'PKG-MAT-001', 
    name: 'Printed Pouches 250g Chilli', 
    category: 'Packaging Materials', 
    stock: 5000, 
    minStock: 1000, 
    unit: 'pcs', 
    price: 2.20, 
    lastUpdated: '2026-07-14', 
    ownership: 'DEVNOOR' 
  },
  { 
    sku: 'PKG-MAT-002', 
    name: 'Printed Pouches 100g Turmeric', 
    category: 'Packaging Materials', 
    stock: 8000, 
    minStock: 1500, 
    unit: 'pcs', 
    price: 1.80, 
    lastUpdated: '2026-07-14', 
    ownership: 'DEVNOOR' 
  },
  { 
    sku: 'PKG-MAT-003', 
    name: 'Corrugated Outer Cartons', 
    category: 'Packaging Materials', 
    stock: 350, 
    minStock: 100, 
    unit: 'pcs', 
    price: 45.00, 
    lastUpdated: '2026-07-14', 
    ownership: 'DEVNOOR' 
  },
  { 
    sku: 'FIN-SP-001', 
    name: 'DEVNOOR Turmeric Powder 100g Pouch', 
    category: 'Finished Goods', 
    stock: 1200, 
    minStock: 500, 
    unit: 'packets', 
    price: 28.00, 
    lastUpdated: '2026-07-14', 
    ownership: 'DEVNOOR' 
  },
  { 
    sku: 'FIN-SP-002', 
    name: 'DEVNOOR Guntur Chilli Powder 250g Pouch', 
    category: 'Finished Goods', 
    stock: 850, 
    minStock: 400, 
    unit: 'packets', 
    price: 85.00, 
    lastUpdated: '2026-07-14', 
    ownership: 'DEVNOOR' 
  }
];

const initialGrindingJobs: GrindingJob[] = [
  { 
    id: 'GRD-4089', 
    materialName: 'Guntur Red Chilli',
    customerName: 'Taj Restaurant Group',
    customerRawMaterialKg: 200, 
    devnoorRawMaterialAddedKg: 20, 
    totalRawMaterialInputKg: 220, 
    oilOrProcessAdditionKg: 5, 
    totalPhysicalProcessInputKg: 225, 
    finalPowderOutputKg: 218.25, 
    actualProcessDifferenceKg: 6.75, 
    actualProcessDifferencePercent: 3.0, 
    devnoorFinalPowderTakeKg: 19.84, 
    customerFinalPowderOutputKg: 198.41, 
    operator: 'Ram Singh', 
    status: 'RECONCILED',
    date: '2026-07-14',
    sieveMeshSize: '60 Mesh',
    millTemperatureCelsius: 47,
    includeOilInContribution: false,
    grindingChargePerKg: 12,
    grindingFeeTotal: 2400,
    chargePaymentStatus: 'Unpaid',
    chargeInvoiceId: 'GRD-INV-GRD-4089',
    devRawStockApplied: true,
    devTakeStockApplied: true,
    serviceInvoiceCreated: true,
  },
  { 
    id: 'GRD-4088', 
    materialName: 'Nizamabad Turmeric',
    customerName: 'Akshaya Caterers',
    customerRawMaterialKg: 300, 
    devnoorRawMaterialAddedKg: 0, 
    totalRawMaterialInputKg: 300, 
    oilOrProcessAdditionKg: 0, 
    totalPhysicalProcessInputKg: 300, 
    finalPowderOutputKg: 0, 
    actualProcessDifferenceKg: 0, 
    actualProcessDifferencePercent: 0, 
    devnoorFinalPowderTakeKg: 0, 
    customerFinalPowderOutputKg: 0, 
    operator: 'Karan Johar', 
    status: 'IN_PROGRESS',
    date: '2026-07-14',
    sieveMeshSize: '80 Mesh',
    millTemperatureCelsius: 44,
    includeOilInContribution: false,
    grindingChargePerKg: 12,
    grindingFeeTotal: 3600,
    chargePaymentStatus: 'N/A',
    chargeInvoiceId: undefined,
    devRawStockApplied: true,
    devTakeStockApplied: false,
    serviceInvoiceCreated: false,
  }
];

const bomDefinitions: BomDefinition[] = [
  { id: 'BOM-TURMERIC-100G', productSku: 'FIN-SP-001', productName: 'DEVNOOR Turmeric Powder 100g Pouch', outputUnit: 'packets', standardBatchQty: 1000, components: [
    { sku: 'SEM-SP-002', itemName: 'Nizamabad Turmeric Powder (Bulk)', quantityPerBatch: 100, unit: 'kg' },
    { sku: 'PKG-MAT-002', itemName: 'Printed Pouches 100g Turmeric', quantityPerBatch: 1000, unit: 'pcs' },
    { sku: 'PKG-MAT-003', itemName: 'Corrugated Outer Cartons', quantityPerBatch: 20, unit: 'pcs' },
  ]},
  { id: 'BOM-CHILLI-250G', productSku: 'FIN-SP-002', productName: 'DEVNOOR Guntur Chilli Powder 250g Pouch', outputUnit: 'packets', standardBatchQty: 1000, components: [
    { sku: 'SEM-SP-001', itemName: 'Guntur Chilli Powder (Bulk)', quantityPerBatch: 250, unit: 'kg' },
    { sku: 'PKG-MAT-001', itemName: 'Printed Pouches 250g Chilli', quantityPerBatch: 1000, unit: 'pcs' },
    { sku: 'PKG-MAT-003', itemName: 'Corrugated Outer Cartons', quantityPerBatch: 20, unit: 'pcs' },
  ]},
];

const initialProductionJobs: ProductionJob[] = [
  { id: 'JOB-PR-1024', bomId: 'BOM-TURMERIC-100G', productSku: 'FIN-SP-001', productName: 'DEVNOOR Turmeric Powder 100g Pouch', plannedQuantity: 1500, actualGoodOutputQty: 0, rejectedOutputQty: 0, line: 'Packing Line 1', operator: 'Amit Patel', status: 'IN_PROGRESS', actualConsumptions: [], stockPostingApplied: false, createdAt: '2026-07-14T08:00:00.000Z', startedAt: '2026-07-14T08:05:00.000Z' },
  { id: 'JOB-PR-1022', bomId: 'BOM-CHILLI-250G', productSku: 'FIN-SP-002', productName: 'DEVNOOR Guntur Chilli Powder 250g Pouch', plannedQuantity: 800, actualGoodOutputQty: 800, rejectedOutputQty: 0, line: 'Packing Line 2', operator: 'Deepak Kumar', status: 'RECONCILED', actualConsumptions: [{ sku: 'SEM-SP-001', quantity: 200, unit: 'kg' }, { sku: 'PKG-MAT-001', quantity: 800, unit: 'pcs' }, { sku: 'PKG-MAT-003', quantity: 16, unit: 'pcs' }], stockPostingApplied: true, createdAt: '2026-07-13T08:00:00.000Z', reconciledAt: '2026-07-13T12:00:00.000Z' },
];

const initialPurchases: PurchaseBill[] = [
  {
    id: 'BILL-2026-0923',
    supplierName: 'Guntur Mirchi Yard Traders',
    date: '2026-07-14',
    totalAmount: 42000.00,
    paidAmount: 42000,
    balanceDue: 0,
    stockReceiptApplied: true,
    deliveryStatus: 'Received',
    paymentStatus: 'Paid',
    lineItems: [
      { sku: 'RAW-SP-001', itemName: 'Guntur Red Chilli (Whole)', quantity: 200, unit: 'kg', unitCost: 210 }
    ]
  },
  {
    id: 'BILL-2026-0922',
    supplierName: 'Nizamabad APMC Mandi',
    date: '2026-07-12',
    totalAmount: 65000.00,
    paidAmount: 0,
    balanceDue: 65000,
    stockReceiptApplied: false,
    deliveryStatus: 'In Transit',
    paymentStatus: 'Unpaid',
    lineItems: [
      { sku: 'RAW-SP-002', itemName: 'Nizamabad Turmeric Finger', quantity: 450, unit: 'kg', unitCost: 145 }
    ]
  },
  {
    id: 'BILL-2026-0921',
    supplierName: 'Indian Packing Foils Ltd',
    date: '2026-07-08',
    totalAmount: 25000.00,
    paidAmount: 0,
    balanceDue: 25000,
    stockReceiptApplied: true,
    deliveryStatus: 'Received',
    paymentStatus: 'Partial',
    lineItems: [
      { sku: 'PKG-MAT-001', itemName: 'Printed Pouches 250g Chilli', quantity: 5000, unit: 'pcs', unitCost: 2.2 },
      { sku: 'PKG-MAT-002', itemName: 'Printed Pouches 100g Turmeric', quantity: 6000, unit: 'pcs', unitCost: 1.8 }
    ]
  },
  {
    id: 'BILL-2026-0920',
    supplierName: 'Gujarat Cumin Farms',
    date: '2026-07-01',
    totalAmount: 38000.00,
    paidAmount: 38000,
    balanceDue: 0,
    stockReceiptApplied: true,
    deliveryStatus: 'Received',
    paymentStatus: 'Paid',
    lineItems: [
      { sku: 'RAW-SP-004', itemName: 'Cumin Seeds (Whole)', quantity: 100, unit: 'kg', unitCost: 340 }
    ]
  }
];

const initialSales: SalesInvoice[] = [
  {
    id: 'INV-2026-0894',
    customerName: 'Apna Bazaar Supermarket',
    date: '2026-07-14',
    dueDate: '2026-08-14',
    totalAmount: 85200.00,
    paidAmount: 85200.00,
    balanceDue: 0.00,
    status: 'Paid',
    lineItems: [
      { sku: 'FIN-SP-002', itemName: 'DEVNOOR Guntur Chilli Powder 250g Pouch', quantity: 1000, unit: 'packets', unitPrice: 85.2 }
    ]
  },
  {
    id: 'INV-2026-0893',
    customerName: 'Akshaya Caterers',
    date: '2026-07-12',
    dueDate: '2026-08-12',
    totalAmount: 42000.00,
    paidAmount: 37600.00,
    balanceDue: 4400.00,
    status: 'Partial',
    lineItems: [
      { sku: 'FIN-SP-001', itemName: 'DEVNOOR Turmeric Powder 100g Pouch', quantity: 1500, unit: 'packets', unitPrice: 28 }
    ]
  },
  {
    id: 'INV-2026-0892',
    customerName: 'Taj Restaurant Group',
    date: '2026-07-10',
    dueDate: '2026-08-10',
    totalAmount: 124500.00,
    paidAmount: 100150.00,
    balanceDue: 24350.00,
    status: 'Partial',
    lineItems: [
      { sku: 'FIN-SP-002', itemName: 'DEVNOOR Guntur Chilli Powder 250g Pouch', quantity: 800, unit: 'packets', unitPrice: 85 },
      { sku: 'FIN-SP-001', itemName: 'DEVNOOR Turmeric Powder 100g Pouch', quantity: 2000, unit: 'packets', unitPrice: 28 }
    ]
  },
  // Grinding service charge — no product line items (no FG stock deduction)
  {
    id: 'GRD-INV-GRD-4089',
    customerName: 'Taj Restaurant Group',
    date: '2026-07-14',
    dueDate: '2026-08-13',
    totalAmount: 2400.00,
    paidAmount: 0,
    balanceDue: 2400.00,
    status: 'Unpaid',
    grindingJobId: 'GRD-4089',
    serviceDescription: 'Grinding Service Charge for Guntur Red Chilli',
    grindingQuantity: 200,
    ratePerKg: 12,
    lineItems: []
  }
];

const initialExpenses: ExpenseVoucher[] = [
  { id: 'EXP-2026-5431', category: 'Utilities', description: 'Industrial Electricity Bill - July', date: '2026-07-13', amount: 18450, approvalStatus: 'Approved', paidAmount: 18450, balanceDue: 0, paymentStatus: 'Paid', createdAt: '2026-07-13T10:00:00.000Z' },
  { id: 'EXP-2026-5430', category: 'Payroll', description: 'Factory Staff Wages - Weekly', date: '2026-07-10', amount: 24500, approvalStatus: 'Approved', paidAmount: 24500, balanceDue: 0, paymentStatus: 'Paid', createdAt: '2026-07-10T10:00:00.000Z' },
  { id: 'EXP-2026-5429', category: 'Maintenance', description: 'Grinding Mill Spindle Bearing Replacement', date: '2026-07-08', amount: 4890, approvalStatus: 'Pending', paidAmount: 0, balanceDue: 4890, paymentStatus: 'Unpaid', createdAt: '2026-07-08T10:00:00.000Z' }
];

const initialCustomers: Customer[] = [
  { id: 'CLI-8890', companyName: 'Apna Bazaar Supermarket', contactPerson: 'Suresh Gupta', email: 'suresh@apnabazaar.in', phone: '+91 98200 19283', totalOrderVolume: 185200.00, outstandingBalance: 0.00, status: 'Active' },
  { id: 'CLI-8891', companyName: 'Akshaya Caterers', contactPerson: 'Ramesh Iyer', email: 'ramesh@akshayafoods.com', phone: '+91 98140 14998', totalOrderVolume: 42000.00, outstandingBalance: 4400.00, status: 'Active' },
  { id: 'CLI-8892', companyName: 'Taj Restaurant Group', contactPerson: 'Chef Vikram', email: 'kitchen.taj@tajhotels.com', phone: '+91 99200 12772', totalOrderVolume: 124500.00, outstandingBalance: 24350.00, status: 'Active' }
];

const initialSuppliers: Supplier[] = [
  { id: 'VEN-0120', vendorName: 'Guntur Mirchi Yard Traders', segment: 'Whole Spices', representative: 'K. Reddy', email: 'reddy@gunturmirchi.com', accountsPayable: 42000.00, leadTime: 4, status: 'Preferred' },
  { id: 'VEN-0121', vendorName: 'Nizamabad APMC Mandi', segment: 'Turmeric Mandi', representative: 'M. Harish', email: 'harish@nizamabadapmc.gov.in', accountsPayable: 65000.00, leadTime: 6, status: 'Active' },
  { id: 'VEN-0122', vendorName: 'Indian Packing Foils Ltd', segment: 'Packaging Material', representative: 'V. Sharma', email: 'sales@indianfoils.co.in', accountsPayable: 25000.00, leadTime: 10, status: 'Preferred' }
];

const initialTransactions: StockTransaction[] = [
  {
    id: 'TXN-10001',
    date: '2026-07-14',
    timestamp: '2026-07-14T09:00:00.000Z',
    sku: 'RAW-SP-001',
    itemName: 'Guntur Red Chilli (Whole)',
    type: 'PURCHASE_IN',
    quantity: 200,
    unit: 'kg',
    referenceId: 'BILL-2026-0923',
    referenceType: 'purchase',
    operator: 'Nooruddin Owner',
    notes: 'Stock inward from purchase line item'
  },
  {
    id: 'TXN-10002',
    date: '2026-07-14',
    timestamp: '2026-07-14T11:00:00.000Z',
    sku: 'RAW-SP-001',
    itemName: 'Guntur Red Chilli (Whole)',
    type: 'GRINDING_DEV_RAW_OUT',
    quantity: 20,
    unit: 'kg',
    referenceId: 'GRD-4089',
    referenceType: 'grinding',
    operator: 'Ram Singh',
    notes: 'Devnoor spice added to custom grinding batch'
  },
  {
    id: 'TXN-10003',
    date: '2026-07-14',
    timestamp: '2026-07-14T11:05:00.000Z',
    sku: 'OIL-ADD-001',
    itemName: 'Refined Cotton Seed Oil',
    type: 'GRINDING_DEV_RAW_OUT',
    quantity: 5,
    unit: 'L',
    referenceId: 'GRD-4089',
    referenceType: 'grinding',
    operator: 'Ram Singh',
    notes: 'Cotton seed oil / process addition for custom job'
  },
  {
    id: 'TXN-10004',
    date: '2026-07-14',
    timestamp: '2026-07-14T14:00:00.000Z',
    sku: 'SEM-SP-001',
    itemName: 'Guntur Chilli Powder (Bulk)',
    type: 'GRINDING_DEV_TAKE_IN',
    quantity: 19.84,
    unit: 'kg',
    referenceId: 'GRD-4089',
    referenceType: 'grinding',
    operator: 'Ram Singh',
    notes: 'Devnoor final powder take-back'
  }
];

export const AppContextProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const auth = useAuth();
  const [inventory, setInventory] = useState<InventoryItem[]>(() => {
    const loaded = loadFromStorage(STORAGE_KEYS.inventory, initialInventory, normalizeInventoryItem);
    const seen = new Set<string>();
    return loaded.filter((item) => { const key = item.sku.toUpperCase(); if (seen.has(key)) return false; seen.add(key); return true; });
  });
  const [grindingJobs, setGrindingJobs] = useState<GrindingJob[]>(() =>
    loadFromStorage(STORAGE_KEYS.grindingJobs, initialGrindingJobs, normalizeGrindingJob)
  );
  const [productionJobs, setProductionJobs] = useState<ProductionJob[]>(() =>
    loadFromStorage(STORAGE_KEYS.productionJobs, initialProductionJobs, normalizeProductionJob)
  );
  const [blendingBatches, setBlendingBatches] = useState<BlendingBatch[]>(() =>
    loadFromStorage(STORAGE_KEYS.blendingBatches, [], normalizeBlendingBatch)
  );
  const [purchases, setPurchases] = useState<PurchaseBill[]>(() =>
    loadFromStorage(STORAGE_KEYS.purchases, initialPurchases, normalizePurchaseBill)
  );
  const [sales, setSales] = useState<SalesInvoice[]>(() =>
    loadFromStorage(STORAGE_KEYS.sales, initialSales, normalizeSalesInvoice)
  );
  const [payments, setPayments] = useState<InvoicePayment[]>(() =>
    loadFromStorage(STORAGE_KEYS.payments, [], normalizeInvoicePayment)
  );
  const [purchasePayments, setPurchasePayments] = useState<PurchasePayment[]>(() =>
    loadFromStorage(STORAGE_KEYS.purchasePayments, [], normalizePurchasePayment)
  );
  const [expenses, setExpenses] = useState<ExpenseVoucher[]>(() =>
    loadFromStorage(STORAGE_KEYS.expenses, initialExpenses, normalizeExpenseVoucher)
  );
  const [expensePayments, setExpensePayments] = useState<ExpensePayment[]>(() =>
    loadFromStorage(STORAGE_KEYS.expensePayments, [], normalizeExpensePayment)
  );
  const [customers, setCustomers] = useState<Customer[]>(() =>
    loadFromStorage(STORAGE_KEYS.customers, initialCustomers)
  );
  const [suppliers, setSuppliers] = useState<Supplier[]>(() =>
    loadFromStorage(STORAGE_KEYS.suppliers, initialSuppliers)
  );
  const [transactions, setTransactions] = useState<StockTransaction[]>(() =>
    loadFromStorage(STORAGE_KEYS.stockTransactions, initialTransactions, normalizeStockTransaction)
  );
  const [auditEvents, setAuditEvents] = useState<AuditEvent[]>(() =>
    loadFromStorage(STORAGE_KEYS.auditEvents, [], normalizeAuditEvent)
  );
  const initialSystemUsers: SystemUser[] = [
    { id: 'USR-NOORUDDIN', name: 'Nooruddin Owner', role: 'Administrator', status: 'Active', createdAt: new Date().toISOString() },
    { id: 'USR-SHUBHAM', name: 'Shubham', role: 'Manager', status: 'Active', createdAt: new Date().toISOString() },
  ];
  const [systemUsers, setSystemUsers] = useState<SystemUser[]>(() => loadFromStorage(STORAGE_KEYS.systemUsers, initialSystemUsers));
  const initialMasterOptions: MasterOption[] = [
    ...['Bank Transfer','UPI','Cash','Cheque','Company Card','Other'].map((name,i)=>({id:`M-PAY-${i}`,type:'paymentMethod' as const,name,status:'Active' as const,createdAt:new Date().toISOString()})),
    ...['Raw Spices','Ground Powders','Finished Goods','Packaging Materials','Processing Materials'].map((name,i)=>({id:`M-CAT-${i}`,type:'inventoryCategory' as const,name,status:'Active' as const,createdAt:new Date().toISOString()})),
    ...['kg','g','L','pcs','packets'].map((name,i)=>({id:`M-UNIT-${i}`,type:'unit' as const,name,status:'Active' as const,createdAt:new Date().toISOString()})),
    ...['Utilities','Logistics','Payroll','Maintenance','Administrative','Other'].map((name,i)=>({id:`M-EXP-${i}`,type:'expenseCategory' as const,name,status:'Active' as const,createdAt:new Date().toISOString()})),
    ...['Packing Line 1','Packing Line 2'].map((name,i)=>({id:`M-LINE-${i}`,type:'productionLine' as const,name,status:'Active' as const,createdAt:new Date().toISOString()})),
  ];
  const [masterOptions,setMasterOptions]=useState<MasterOption[]>(()=>loadFromStorage(STORAGE_KEYS.masterOptions,initialMasterOptions));
  const [companyProfile,setCompanyProfile]=useState<CompanyProfile>(()=>{ try { const raw=localStorage.getItem(STORAGE_KEYS.companyProfile); return raw?JSON.parse(raw):{companyName:'DEVNOOR Masala',displayName:'DEVNOOR OS'}; } catch { return {companyName:'DEVNOOR Masala',displayName:'DEVNOOR OS'}; }});
  // Phase 18C: Supabase mode hydrates and persists one centralized, versioned organization state.
  // Local mode retains Phase 17 persistence unchanged.
  const cloudMode = dataMode === 'supabase';
  const cloudHydratedRef = useRef(false);
  const cloudVersionRef = useRef(0);
  const cloudWriteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cloudWriteBusyRef = useRef(false);
  const cloudWriteQueuedRef = useRef(false);
  const [cloudPersistenceError, setCloudPersistenceError] = useState<string | null>(null);

  const activeMasterOptions=(type:MasterType)=>masterOptions.filter(x=>x.type===type&&x.status==='Active');
  const addMasterOption=(type:MasterType,name:string):StockMutationResult=>{const clean=name.trim();if(!clean)return{success:false,error:'Name is required.'};if(masterOptionsRef.current.some(x=>x.type===type&&x.name.toLowerCase()===clean.toLowerCase()))return{success:false,error:'This master value already exists.'};setMasterOptions(prev=>[...prev,{id:`MASTER-${Date.now()}-${crypto.randomUUID?.()||Math.random().toString(36).slice(2)}`,type,name:clean,status:'Active',createdAt:new Date().toISOString()}]);return{success:true};};
  const updateMasterOptionStatus=(id:string,status:'Active'|'Inactive'):StockMutationResult=>{if(!masterOptionsRef.current.some(x=>x.id===id))return{success:false,error:'Master value not found.'};setMasterOptions(prev=>prev.map(x=>x.id===id?{...x,status}:x));return{success:true};};
  const updateCompanyProfile=(profile:CompanyProfile):StockMutationResult=>{if(!profile.companyName.trim()||!profile.displayName.trim())return{success:false,error:'Company Name and Display Name are required.'};setCompanyProfile(profile);return{success:true};};
  // Phase 18B: actor identity is session-derived. It is never selected from the header.
  const activeOperator = auth.fullName || 'Authenticated User';
  const setActiveOperator = (_operator: string) => { /* retained only for Phase 17 backup compatibility; identity is immutable in 18B */ };

  /** Refs mirror latest state for synchronous grinding lifecycle mutations (avoids stale closures / double-apply). */
  const inventoryRef = useRef(inventory);
  inventoryRef.current = inventory;
  const grindingJobsRef = useRef(grindingJobs);
  grindingJobsRef.current = grindingJobs;
  const productionJobsRef = useRef(productionJobs);
  productionJobsRef.current = productionJobs;
  const blendingBatchesRef = useRef(blendingBatches); blendingBatchesRef.current = blendingBatches;
  const transactionsRef = useRef(transactions);
  transactionsRef.current = transactions;
  const salesRef = useRef(sales);
  salesRef.current = sales;
  const paymentsRef = useRef(payments);
  paymentsRef.current = payments;
  const purchasesRef = useRef(purchases);
  purchasesRef.current = purchases;
  const purchasePaymentsRef = useRef(purchasePayments);
  purchasePaymentsRef.current = purchasePayments;
  const expensesRef = useRef(expenses); expensesRef.current = expenses;
  const expensePaymentsRef = useRef(expensePayments); expensePaymentsRef.current = expensePayments;
  const customersRef = useRef(customers); customersRef.current = customers;
  const suppliersRef = useRef(suppliers); suppliersRef.current = suppliers;
  const systemUsersRef = useRef(systemUsers); systemUsersRef.current = systemUsers;
  const masterOptionsRef = useRef(masterOptions); masterOptionsRef.current = masterOptions;
  // Phase 16.1: snapshot the active user when a mutation is invoked so audit attribution cannot drift.
  const pendingAuditActorsRef = useRef(new Map<string, string>());
  const captureAuditActor = (recordId: string) => { if (recordId) pendingAuditActorsRef.current.set(recordId, activeOperator); };

  const [storageHealthy, setStorageHealthy] = useState(() => !getStorageCorruption());
  const persist = <T,>(key: string, value: T) => { if (cloudMode) return; if (!saveToStorage(key, value)) setStorageHealthy(false); };

  // Persist domain state whenever it changes
  useEffect(() => {
    persist(STORAGE_KEYS.inventory, inventory);
  }, [inventory]);

  useEffect(() => {
    persist(STORAGE_KEYS.grindingJobs, grindingJobs);
  }, [grindingJobs]);

  useEffect(() => {
    persist(STORAGE_KEYS.productionJobs, productionJobs);
  }, [productionJobs]);
  useEffect(() => { persist(STORAGE_KEYS.blendingBatches, blendingBatches); }, [blendingBatches]);

  useEffect(() => {
    persist(STORAGE_KEYS.purchases, purchases);
  }, [purchases]);

  useEffect(() => {
    persist(STORAGE_KEYS.sales, sales);
  }, [sales]);

  useEffect(() => {
    persist(STORAGE_KEYS.payments, payments);
  }, [payments]);

  useEffect(() => {
    persist(STORAGE_KEYS.purchasePayments, purchasePayments);
  }, [purchasePayments]);

  useEffect(() => { persist(STORAGE_KEYS.expenses, expenses); }, [expenses]);
  useEffect(() => { persist(STORAGE_KEYS.expensePayments, expensePayments); }, [expensePayments]);

  useEffect(() => {
    persist(STORAGE_KEYS.customers, customers);
  }, [customers]);

  useEffect(() => {
    persist(STORAGE_KEYS.suppliers, suppliers);
  }, [suppliers]);

  useEffect(() => {
    persist(STORAGE_KEYS.stockTransactions, transactions);
  }, [transactions]);
  useEffect(() => { persist(STORAGE_KEYS.auditEvents, auditEvents); }, [auditEvents]);
  useEffect(() => { persist(STORAGE_KEYS.systemUsers, systemUsers); }, [systemUsers]);
  useEffect(()=>{persist(STORAGE_KEYS.masterOptions,masterOptions)},[masterOptions]);
  useEffect(()=>{persist(STORAGE_KEYS.companyProfile,companyProfile)},[companyProfile]);
  // Phase 17: one versioned recovery snapshot for the complete connected state.
  useEffect(() => {
    const data: Record<string, unknown> = {
      [STORAGE_KEYS.inventory]: inventory, [STORAGE_KEYS.stockTransactions]: transactions,
      [STORAGE_KEYS.grindingJobs]: grindingJobs, [STORAGE_KEYS.productionJobs]: productionJobs,
      [STORAGE_KEYS.blendingBatches]: blendingBatches, [STORAGE_KEYS.purchases]: purchases,
      [STORAGE_KEYS.sales]: sales, [STORAGE_KEYS.expenses]: expenses, [STORAGE_KEYS.customers]: customers,
      [STORAGE_KEYS.suppliers]: suppliers, [STORAGE_KEYS.payments]: payments,
      [STORAGE_KEYS.purchasePayments]: purchasePayments, [STORAGE_KEYS.expensePayments]: expensePayments,
      [STORAGE_KEYS.auditEvents]: auditEvents, [STORAGE_KEYS.systemUsers]: systemUsers,
      [STORAGE_KEYS.masterOptions]: masterOptions, [STORAGE_KEYS.activeOperator]: activeOperator,
      [STORAGE_KEYS.companyProfile]: companyProfile,
    };
    if (!cloudMode && !commitDurableState(data)) setStorageHealthy(false);
  }, [inventory, transactions, grindingJobs, productionJobs, blendingBatches, purchases, sales, expenses, customers, suppliers, payments, purchasePayments, expensePayments, auditEvents, systemUsers, masterOptions, activeOperator, companyProfile]);

  useEffect(() => {
    if (!cloudMode || !supabase || !auth.organizationId || cloudHydratedRef.current) return;
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase.rpc('load_devnoor_app_state', { p_organization_id: auth.organizationId });
      if (cancelled) return;
      if (error) { setCloudPersistenceError(`Cloud load failed: ${error.message}`); setStorageHealthy(false); return; }
      const row = data?.[0];
      if (row?.state && Object.keys(row.state).length) {
        const x = row.state as any;
        setInventory(x.inventory ?? []); setTransactions(x.transactions ?? []); setGrindingJobs(x.grindingJobs ?? []);
        setProductionJobs(x.productionJobs ?? []); setBlendingBatches(x.blendingBatches ?? []); setPurchases(x.purchases ?? []);
        setSales(x.sales ?? []); setExpenses(x.expenses ?? []); setCustomers(x.customers ?? []); setSuppliers(x.suppliers ?? []);
        setPayments(x.payments ?? []); setPurchasePayments(x.purchasePayments ?? []); setExpensePayments(x.expensePayments ?? []);
        setAuditEvents(x.auditEvents ?? []); setSystemUsers(x.systemUsers ?? []); setMasterOptions(x.masterOptions ?? []);
        if (x.companyProfile) setCompanyProfile(x.companyProfile);
        cloudVersionRef.current = Number(row.version ?? 0);
      }
      cloudHydratedRef.current = true;
    })();
    return () => { cancelled = true; };
  }, [cloudMode, auth.organizationId]);

  useEffect(() => {
    if (!cloudMode || !supabase || !auth.organizationId || !cloudHydratedRef.current) return;
    const state = { inventory, transactions, grindingJobs, productionJobs, blendingBatches, purchases, sales, expenses, customers, suppliers, payments, purchasePayments, expensePayments, auditEvents, systemUsers, masterOptions, companyProfile };
    const write = async () => {
      if (cloudWriteBusyRef.current) { cloudWriteQueuedRef.current = true; return; }
      cloudWriteBusyRef.current = true;
      const { data, error } = await supabase!.rpc('save_devnoor_app_state', { p_organization_id: auth.organizationId!, p_expected_version: cloudVersionRef.current, p_state: state });
      cloudWriteBusyRef.current = false;
      if (error) {
        setCloudPersistenceError(error.message.includes('CLOUD_STATE_CONFLICT') ? 'Cloud data changed on another PC. Refresh DEVNOOR OS before continuing.' : `Cloud save failed: ${error.message}`);
        setStorageHealthy(false);
        return;
      }
      cloudVersionRef.current = Number(data);
      setCloudPersistenceError(null); setStorageHealthy(true);
      if (cloudWriteQueuedRef.current) { cloudWriteQueuedRef.current = false; setTimeout(write, 0); }
    };
    if (cloudWriteTimerRef.current) clearTimeout(cloudWriteTimerRef.current);
    cloudWriteTimerRef.current = setTimeout(write, 150);
    return () => { if (cloudWriteTimerRef.current) clearTimeout(cloudWriteTimerRef.current); };
  }, [cloudMode, auth.organizationId, inventory, transactions, grindingJobs, productionJobs, blendingBatches, purchases, sales, expenses, customers, suppliers, payments, purchasePayments, expensePayments, auditEvents, systemUsers, masterOptions, companyProfile]);

  // Phase 12: append-only business activity trail. Existing Phase 1-11 records are baseline only; no fake backfill.
  const auditBaseline = useRef(false);
  const previousAuditState = useRef<any>(null);
  useEffect(() => {
    const current = { inventory, grindingJobs, productionJobs, blendingBatches, purchases, sales, payments, purchasePayments, expenses, expensePayments, customers, suppliers, transactions };
    if (!auditBaseline.current) { auditBaseline.current = true; previousAuditState.current = current; return; }
    const prev = previousAuditState.current;
    const events: Omit<AuditEvent,'id'|'timestamp'|'actor'>[] = [];
    const created = (before:any[], after:any[], module:AuditModule, action:string, label:(x:any)=>string) => after.filter(x=>!before.some(y=>y.id===x.id || (module==='inventory'&&y.sku===x.sku))).forEach(x=>events.push({module,action,recordId:module==='inventory'?x.sku:x.id,summary:label(x)}));
    const transitions = (before:any[], after:any[], module:AuditModule, prefix:string) => after.forEach(x=>{const old=before.find(y=>y.id===x.id);if(old&&old.status!==x.status)events.push({module,action:`${prefix}_${String(x.status).replace(/ /g,'_')}`,recordId:x.id,summary:`${x.id} changed from ${old.status} to ${x.status}`});});
    created(prev.inventory,inventory,'inventory','INVENTORY_ITEM_CREATED',x=>`Created inventory item ${x.sku} — ${x.name}`);
    created(prev.grindingJobs,grindingJobs,'grinding','GRINDING_JOB_CREATED',x=>`Created grinding job ${x.id}`); transitions(prev.grindingJobs,grindingJobs,'grinding','GRINDING');
    created(prev.productionJobs,productionJobs,'production','PRODUCTION_JOB_CREATED',x=>`Created production job ${x.id}`); transitions(prev.productionJobs,productionJobs,'production','PRODUCTION');
    created(prev.blendingBatches,blendingBatches,'blending','BLENDING_BATCH_CREATED',x=>`Created blending batch ${x.id}`); transitions(prev.blendingBatches,blendingBatches,'blending','BLENDING');
    created(prev.purchases,purchases,'purchase','PURCHASE_CREATED',x=>`Created purchase ${x.id} for ${x.supplierName}`);
    purchases.forEach(x=>{const o=prev.purchases.find((y:any)=>y.id===x.id);if(o&&o.deliveryStatus!==x.deliveryStatus&&x.deliveryStatus==='Received')events.push({module:'purchase',action:'PURCHASE_RECEIVED',recordId:x.id,summary:`Received stock for purchase ${x.id}`})});
    created(prev.sales,sales,'sales','SALES_INVOICE_CREATED',x=>`Created sales invoice ${x.id} for ${x.customerName}`);
    created(prev.payments,payments,'sales','SALES_PAYMENT_RECORDED',x=>`Recorded customer payment ₹${x.amount} for ${x.invoiceId}`);
    created(prev.purchasePayments,purchasePayments,'purchase','PURCHASE_PAYMENT_RECORDED',x=>`Recorded supplier payment ₹${x.amount} for ${x.purchaseId}`);
    created(prev.expenses,expenses,'expenses','EXPENSE_CREATED',x=>`Created expense ${x.id} — ${x.description}`);
    expenses.forEach(x=>{const o=prev.expenses.find((y:any)=>y.id===x.id);if(o&&o.approvalStatus!==x.approvalStatus)events.push({module:'expenses',action:`EXPENSE_${x.approvalStatus.toUpperCase()}`,recordId:x.id,summary:`Expense ${x.id} ${x.approvalStatus.toLowerCase()}`})});
    created(prev.expensePayments,expensePayments,'expenses','EXPENSE_PAYMENT_RECORDED',x=>`Recorded expense payment ₹${x.amount} for ${x.expenseId}`);
    created(prev.customers,customers,'customers','CUSTOMER_CREATED',x=>`Created customer ${x.companyName}`); created(prev.suppliers,suppliers,'suppliers','SUPPLIER_CREATED',x=>`Created supplier ${x.vendorName}`);
    const newManual=transactions.filter(x=>!prev.transactions.some((y:any)=>y.id===x.id)&&(x.type==='MANUAL_IN'||x.type==='MANUAL_OUT'||x.type==='ADJUSTMENT')); newManual.forEach(x=>events.push({module:'inventory',action:'STOCK_MANUALLY_ADJUSTED',recordId:x.sku,summary:`${x.type} ${x.quantity} ${x.unit} on ${x.sku}`}));
    if(events.length) setAuditEvents(old=>[...events.map(e=>({...e,id:`AUD-${Date.now()}-${crypto.randomUUID?.()||Math.random().toString(36).slice(2)}`,timestamp:new Date().toISOString(),actor:pendingAuditActorsRef.current.get(e.recordId) || activeOperator})),...old]);
    events.forEach(e => pendingAuditActorsRef.current.delete(e.recordId));
    previousAuditState.current=current;
  }, [inventory,grindingJobs,productionJobs,blendingBatches,purchases,sales,payments,purchasePayments,expenses,expensePayments,customers,suppliers,transactions]);

  const makeTxnId = () => `TXN-${Date.now()}-${crypto.randomUUID?.() || Math.random().toString(36).slice(2)}`;

  const postingManifestState = (referenceId: string, expected: { sku: string; type: StockMovementType; quantity: number }[]): 'none'|'complete'|'partial' => {
    const rows = transactionsRef.current.filter(t => t.referenceId === referenceId && expected.some(e => e.type === t.type));
    if (rows.length === 0) return 'none';
    const unmatched = [...rows];
    const complete = expected.every(e => {
      const index = unmatched.findIndex(t => t.sku === e.sku && t.type === e.type && Math.abs(t.quantity - Math.abs(e.quantity)) < 0.000001);
      if (index < 0) return false; unmatched.splice(index, 1); return true;
    }) && unmatched.length === 0;
    return complete ? 'complete' : 'partial';
  };

  /** Validate then apply multiple stock deltas atomically (all or nothing). */
  const applyStockMoves = (
    moves: PendingStockMove[],
    currentInventory: InventoryItem[]
  ): StockMutationResult => {
    if (moves.length === 0) {
      return { success: true };
    }

    // Aggregate net delta per SKU for insufficient-stock checks
    const netBySku = new Map<string, number>();
    for (const move of moves) {
      if (!move.sku || !Number.isFinite(move.qty) || move.qty === 0) {
        return { success: false, error: `Invalid stock movement for SKU "${move.sku || '(empty)'}"` };
      }
      netBySku.set(move.sku, (netBySku.get(move.sku) || 0) + move.qty);
    }

    for (const [sku, netQty] of netBySku) {
      const item = currentInventory.find((i) => i.sku === sku);
      if (!item) {
        return { success: false, error: `Inventory SKU not found: ${sku}` };
      }
      if (netQty < 0 && item.stock + netQty < 0) {
        return {
          success: false,
          error: `Insufficient stock for ${item.name} (${sku}): available ${item.stock} ${item.unit}, required ${Math.abs(netQty)} ${item.unit}`,
        };
      }
    }

    const now = new Date();
    const today = now.toISOString().split('T')[0];
    const timestamp = now.toISOString();

    const newTxns: StockTransaction[] = [];
    for (const move of moves) {
      const item = currentInventory.find((i) => i.sku === move.sku)!;
      newTxns.push({
        id: makeTxnId(),
        date: today,
        timestamp,
        sku: move.sku,
        itemName: item.name,
        type: move.type,
        quantity: Math.abs(move.qty),
        unit: item.unit,
        referenceId: move.referenceId,
        referenceType: move.referenceType,
        operator: move.operator,
        notes: move.notes,
      });
    }

    let nextInventory = currentInventory;
    for (const move of moves) {
      nextInventory = nextInventory.map((item) =>
        item.sku === move.sku
          ? { ...item, stock: item.stock + move.qty, lastUpdated: today }
          : item
      );
    }

    inventoryRef.current = nextInventory;
    transactionsRef.current = [...newTxns, ...transactionsRef.current];
    setInventory(nextInventory);
    setTransactions((prev) => [...newTxns, ...prev]);
    return { success: true };
  };

  const addInventoryItem = (item: InventoryItem): StockMutationResult => { captureAuditActor(item.sku);
    const normalized = normalizeInventoryItem(item);
    if (!normalized) return { success: false, error: 'Inventory item has invalid SKU, name, stock, minimum stock, or price.' };
    item = normalized;
    const exists = inventoryRef.current.find((i) => i.sku.toUpperCase() === item.sku.toUpperCase());
    if (exists) return { success: false, error: `SKU ${item.sku} already exists. Use Stock Adjustment or Purchases to add stock.` };

    const nextInventory = [...inventoryRef.current, item];
    inventoryRef.current = nextInventory;
    setInventory(nextInventory);

    if (item.stock > 0) {
      const now = new Date();
      const newTxn: StockTransaction = {
        id: makeTxnId(),
        date: item.lastUpdated || now.toISOString().split('T')[0],
        timestamp: now.toISOString(),
        sku: item.sku,
        itemName: item.name,
        type: 'MANUAL_IN',
        quantity: item.stock,
        unit: item.unit,
        referenceType: 'manual',
        operator: 'Nooruddin Owner',
        notes: `New SKU registered: ${item.name}`,
      };
      const nextTransactions = [newTxn, ...transactionsRef.current];
      transactionsRef.current = nextTransactions;
      setTransactions(nextTransactions);
    }

    return { success: true };
  };

  const adjustStock = (
    sku: string,
    qty: number,
    type: StockMovementType,
    operator: string,
    referenceId?: string,
    notes?: string,
    referenceType?: StockReferenceType
  ): StockMutationResult => {
    return applyStockMoves(
      [
        {
          sku,
          qty,
          type,
          operator,
          referenceId,
          referenceType:
            referenceType ??
            (type === 'MANUAL_IN' || type === 'MANUAL_OUT'
              ? 'manual'
              : type === 'ADJUSTMENT'
                ? 'adjustment'
                : undefined),
          notes,
        },
      ],
      inventoryRef.current
    );
  };

  const getDevnoorRawSku = (materialName: string) => {
    const name = materialName.toLowerCase();
    if (name.includes('chilli')) return 'RAW-SP-001';
    if (name.includes('turmeric')) return 'RAW-SP-002';
    if (name.includes('coriander')) return 'RAW-SP-003';
    if (name.includes('cumin')) return 'RAW-SP-004';
    return 'RAW-SP-001';
  };

  const getBulkPowderSku = (materialName: string) => {
    const name = materialName.toLowerCase();
    if (name.includes('chilli')) return 'SEM-SP-001';
    if (name.includes('turmeric')) return 'SEM-SP-002';
    if (name.includes('coriander')) return 'SEM-SP-003';
    return 'SEM-SP-002';
  };

  const hasGrindingLedgerMove = (jobId: string, type: StockMovementType) =>
    transactionsRef.current.some((t) => t.referenceId === jobId && t.type === type);

  const buildDevRawOutMoves = (job: GrindingJob): PendingStockMove[] => {
    const moves: PendingStockMove[] = [];

    if (job.devnoorRawMaterialAddedKg > 0) {
      moves.push({
        sku: getDevnoorRawSku(job.materialName),
        qty: -job.devnoorRawMaterialAddedKg,
        type: 'GRINDING_DEV_RAW_OUT',
        operator: job.operator,
        referenceId: job.id,
        referenceType: 'grinding',
        notes: `DEVNOOR raw material added to Job ${job.id}`,
      });
    }

    if (job.oilOrProcessAdditionKg > 0) {
      const additiveSku = job.materialName.toLowerCase().includes('chilli')
        ? 'OIL-ADD-001'
        : 'OIL-ADD-002';
      moves.push({
        sku: additiveSku,
        qty: -job.oilOrProcessAdditionKg,
        type: 'GRINDING_DEV_RAW_OUT',
        operator: job.operator,
        referenceId: job.id,
        referenceType: 'grinding',
        notes: `Process addition consumed in Job ${job.id}`,
      });
    }

    return moves;
  };

  const updateGrindingJob = (jobId: string, updater: (job: GrindingJob) => GrindingJob) => {
    setGrindingJobs((prev) => {
      const next = prev.map((j) => (j.id === jobId ? updater(j) : j));
      grindingJobsRef.current = next;
      return next;
    });
  };

  /** PLANNED — save job only; no stock, invoice, or powder allocation */
  const addGrindingJob = (job: GrindingJob): StockMutationResult => { captureAuditActor(job.id);
    if (job.status !== 'PLANNED') {
      return { success: false, error: 'New grinding jobs must be created in PLANNED status.' };
    }

    if (grindingJobsRef.current.some((j) => j.id === job.id)) {
      return { success: false, error: `Grinding job ${job.id} already exists.` };
    }

    setGrindingJobs((prev) => {
      const next = [
        {
          ...job,
          devRawStockApplied: false,
          devTakeStockApplied: false,
          serviceInvoiceCreated: false,
        },
        ...prev,
      ];
      grindingJobsRef.current = next;
      return next;
    });
    return { success: true };
  };

  /** PLANNED → IN_PROGRESS — deduct DEVNOOR raw/oil only (once) */
  const startGrindingJob = (jobId: string): StockMutationResult => { captureAuditActor(jobId);
    const job = grindingJobsRef.current.find((j) => j.id === jobId);
    if (!job) {
      return { success: false, error: `Grinding job ${jobId} not found.` };
    }
    if (job.status !== 'PLANNED') {
      return { success: false, error: `Job ${jobId} cannot be started from status ${job.status}.` };
    }
    if (job.devRawStockApplied || hasGrindingLedgerMove(jobId, 'GRINDING_DEV_RAW_OUT')) {
      updateGrindingJob(jobId, (j) => ({
        ...j,
        status: 'IN_PROGRESS',
        devRawStockApplied: true,
      }));
      return { success: true };
    }

    const moves = buildDevRawOutMoves(job);
    if (moves.length > 0) {
      const stockResult = applyStockMoves(moves, inventoryRef.current);
      if (!stockResult.success) {
        return stockResult;
      }
    }

    updateGrindingJob(jobId, (j) => ({
      ...j,
      status: 'IN_PROGRESS',
      devRawStockApplied: true,
    }));
    return { success: true };
  };

  /** IN_PROGRESS → COMPLETED — capture output metrics; no invoice or take-in stock */
  const completeGrindingJob = (
    jobId: string,
    data: {
      finalPowderOutputKg: number;
      millTemperatureCelsius?: number;
      sieveMeshSize?: string;
    }
  ): StockMutationResult => { captureAuditActor(jobId);
    const job = grindingJobsRef.current.find((j) => j.id === jobId);
    if (!job) {
      return { success: false, error: `Grinding job ${jobId} not found.` };
    }
    if (job.status !== 'IN_PROGRESS') {
      return { success: false, error: `Job ${jobId} cannot be completed from status ${job.status}.` };
    }
    if (!Number.isFinite(data.finalPowderOutputKg) || data.finalPowderOutputKg <= 0) {
      return { success: false, error: 'Final processed powder weight must be greater than zero.' };
    }

    const processDiffKg = job.totalPhysicalProcessInputKg - data.finalPowderOutputKg;
    const processDiffPct =
      job.totalPhysicalProcessInputKg > 0
        ? (processDiffKg / job.totalPhysicalProcessInputKg) * 100
        : 0;

    updateGrindingJob(jobId, (j) => ({
      ...j,
      status: 'COMPLETED',
      finalPowderOutputKg: data.finalPowderOutputKg,
      actualProcessDifferenceKg: processDiffKg,
      actualProcessDifferencePercent: processDiffPct,
      millTemperatureCelsius: data.millTemperatureCelsius ?? j.millTemperatureCelsius,
      sieveMeshSize: data.sieveMeshSize ?? j.sieveMeshSize,
      devnoorFinalPowderTakeKg: 0,
      customerFinalPowderOutputKg: 0,
    }));
    return { success: true };
  };

  /** COMPLETED → RECONCILED — manual DEVNOOR take, take-in stock, service invoice (each once) */
  const reconcileGrindingJob = (
    jobId: string,
    data: {
      devnoorFinalPowderTakeKg: number;
      includeOilInContribution?: boolean;
      grindingChargePerKg?: number;
    }
  ): StockMutationResult => { captureAuditActor(jobId);
    const job = grindingJobsRef.current.find((j) => j.id === jobId);
    if (!job) {
      return { success: false, error: `Grinding job ${jobId} not found.` };
    }
    if (job.status !== 'COMPLETED') {
      return { success: false, error: `Job ${jobId} cannot be reconciled from status ${job.status}.` };
    }
    if (!Number.isFinite(data.devnoorFinalPowderTakeKg) || data.devnoorFinalPowderTakeKg < 0) {
      return { success: false, error: 'DEVNOOR final powder take must be zero or greater.' };
    }
    if (data.devnoorFinalPowderTakeKg > job.finalPowderOutputKg) {
      return {
        success: false,
        error: `DEVNOOR take (${data.devnoorFinalPowderTakeKg} kg) cannot exceed final powder (${job.finalPowderOutputKg} kg).`,
      };
    }

    const devnoorTake = data.devnoorFinalPowderTakeKg;
    const customerYield = Math.max(0, job.finalPowderOutputKg - devnoorTake);
    const chargePerKg = data.grindingChargePerKg ?? job.grindingChargePerKg;
    const fee = job.customerName ? job.customerRawMaterialKg * chargePerKg : 0;
    const chargeInvId = fee > 0 ? job.chargeInvoiceId ?? `GRD-INV-${jobId}` : undefined;

    const takeAlreadyApplied =
      job.devTakeStockApplied || hasGrindingLedgerMove(jobId, 'GRINDING_DEV_TAKE_IN');

    if (devnoorTake > 0 && !takeAlreadyApplied) {
      const takeMove: PendingStockMove = {
        sku: getBulkPowderSku(job.materialName),
        qty: devnoorTake,
        type: 'GRINDING_DEV_TAKE_IN',
        operator: job.operator,
        referenceId: job.id,
        referenceType: 'grinding',
        notes: `DEVNOOR final powder take from Grinding Job ${job.id}`,
      };
      const stockResult = applyStockMoves([takeMove], inventoryRef.current);
      if (!stockResult.success) {
        return stockResult;
      }
    }

    const invoiceAlreadyCreated =
      job.serviceInvoiceCreated ||
      (chargeInvId ? salesRef.current.some((s) => s.id === chargeInvId) : false) ||
      salesRef.current.some((s) => s.grindingJobId === jobId);

    if (fee > 0 && chargeInvId && !invoiceAlreadyCreated) {
      const jobDateObj = new Date(job.date);
      const dueDateObj = new Date(jobDateObj);
      dueDateObj.setDate(dueDateObj.getDate() + 30);

      const grindingInvoice: SalesInvoice = {
        id: chargeInvId,
        customerName: job.customerName || 'Unknown Customer',
        date: job.date,
        dueDate: dueDateObj.toISOString().split('T')[0],
        totalAmount: fee,
        paidAmount: 0,
        status: 'Unpaid',
        grindingJobId: job.id,
        serviceDescription: `Grinding Service Charge for ${job.materialName}`,
        grindingQuantity: job.customerRawMaterialKg,
        ratePerKg: chargePerKg,
        lineItems: [],
      };
      setSales((prev) => {
        const next = [grindingInvoice, ...prev];
        salesRef.current = next;
        return next;
      });
    }

    updateGrindingJob(jobId, (j) => ({
      ...j,
      status: 'RECONCILED',
      devnoorFinalPowderTakeKg: devnoorTake,
      customerFinalPowderOutputKg: customerYield,
      includeOilInContribution: data.includeOilInContribution ?? j.includeOilInContribution,
      grindingChargePerKg: chargePerKg,
      grindingFeeTotal: fee,
      chargePaymentStatus: fee > 0 ? 'Unpaid' : 'N/A',
      chargeInvoiceId: chargeInvId,
      devTakeStockApplied: devnoorTake > 0 ? true : j.devTakeStockApplied,
      serviceInvoiceCreated: fee > 0 && !!chargeInvId ? true : j.serviceInvoiceCreated,
    }));
    return { success: true };
  };

  /** RECONCILED → CLOSED — administrative only */
  const closeGrindingJob = (jobId: string): StockMutationResult => { captureAuditActor(jobId);
    const job = grindingJobsRef.current.find((j) => j.id === jobId);
    if (!job) {
      return { success: false, error: `Grinding job ${jobId} not found.` };
    }
    if (job.status !== 'RECONCILED') {
      return { success: false, error: `Job ${jobId} cannot be closed from status ${job.status}.` };
    }

    updateGrindingJob(jobId, (j) => ({ ...j, status: 'CLOSED' }));
    return { success: true };
  };

  /** PLANNED → CANCELLED only */
  const cancelGrindingJob = (jobId: string): StockMutationResult => { captureAuditActor(jobId);
    const job = grindingJobsRef.current.find((j) => j.id === jobId);
    if (!job) {
      return { success: false, error: `Grinding job ${jobId} not found.` };
    }
    if (job.status !== 'PLANNED') {
      return {
        success: false,
        error: `Only PLANNED jobs can be cancelled. Job ${jobId} is ${job.status}.`,
      };
    }

    updateGrindingJob(jobId, (j) => ({ ...j, status: 'CANCELLED' }));
    return { success: true };
  };

  const updateProductionJob = (jobId: string, updater: (job: ProductionJob) => ProductionJob) => {
    const next = productionJobsRef.current.map((job) => job.id === jobId ? updater(job) : job);
    productionJobsRef.current = next;
    setProductionJobs(next);
  };

  const addProductionJob = (job: ProductionJob): StockMutationResult => { captureAuditActor(job.id);
    if (productionJobsRef.current.some((j) => j.id === job.id)) return { success: false, error: `Production job ${job.id} already exists.` };
    if (job.status !== 'PLANNED') return { success: false, error: 'New production orders must start as PLANNED.' };
    if (!bomDefinitions.some((b) => b.id === job.bomId && b.productSku === job.productSku)) return { success: false, error: 'A valid explicit BOM is required.' };
    if (!Number.isFinite(job.plannedQuantity) || job.plannedQuantity <= 0) return { success: false, error: 'Planned quantity must be greater than zero.' };
    const next = [job, ...productionJobsRef.current];
    productionJobsRef.current = next; setProductionJobs(next);
    return { success: true };
  };

  const startProductionJob = (jobId: string): StockMutationResult => { captureAuditActor(jobId);
    const job = productionJobsRef.current.find((j) => j.id === jobId);
    if (!job) return { success: false, error: `Production job ${jobId} not found.` };
    if (job.status !== 'PLANNED') return { success: false, error: `Job can only start from PLANNED. Current status: ${job.status}.` };
    updateProductionJob(jobId, (j) => ({ ...j, status: 'IN_PROGRESS', startedAt: new Date().toISOString() }));
    return { success: true };
  };

  const pauseProductionJob = (jobId: string): StockMutationResult => { captureAuditActor(jobId);
    const job = productionJobsRef.current.find((j) => j.id === jobId);
    if (!job || job.status !== 'IN_PROGRESS') return { success: false, error: 'Only IN_PROGRESS jobs can be paused.' };
    updateProductionJob(jobId, (j) => ({ ...j, status: 'PAUSED' })); return { success: true };
  };
  const resumeProductionJob = (jobId: string): StockMutationResult => { captureAuditActor(jobId);
    const job = productionJobsRef.current.find((j) => j.id === jobId);
    if (!job || job.status !== 'PAUSED') return { success: false, error: 'Only PAUSED jobs can be resumed.' };
    updateProductionJob(jobId, (j) => ({ ...j, status: 'IN_PROGRESS' })); return { success: true };
  };
  const completeProductionJob = (jobId: string, data: { actualGoodOutputQty: number; rejectedOutputQty: number; actualConsumptions: ProductionConsumption[]; }): StockMutationResult => { captureAuditActor(jobId);
    const job = productionJobsRef.current.find((j) => j.id === jobId);
    if (!job || job.status !== 'IN_PROGRESS') return { success: false, error: 'Only IN_PROGRESS jobs can be completed.' };
    if (!Number.isFinite(data.actualGoodOutputQty) || data.actualGoodOutputQty <= 0) return { success: false, error: 'Actual good output must be greater than zero.' };
    if (!Number.isFinite(data.rejectedOutputQty) || data.rejectedOutputQty < 0) return { success: false, error: 'Rejected output cannot be negative.' };
    if (!data.actualConsumptions.length || data.actualConsumptions.some((c) => !c.sku || !Number.isFinite(c.quantity) || c.quantity <= 0)) return { success: false, error: 'All actual consumptions must have a SKU and positive quantity.' };
    updateProductionJob(jobId, (j) => ({ ...j, ...data, status: 'COMPLETED', completedAt: new Date().toISOString() }));
    return { success: true };
  };
  const reconcileProductionJob = (jobId: string): StockMutationResult => { captureAuditActor(jobId);
    const job = productionJobsRef.current.find((j) => j.id === jobId);
    if (!job) return { success: false, error: `Production job ${jobId} not found.` };
    if (job.status !== 'COMPLETED') return { success: false, error: `Only COMPLETED jobs can be reconciled. Current status: ${job.status}.` };
    const expectedPosting = [...job.actualConsumptions.map(c => ({ sku:c.sku, type:'PRODUCTION_CONSUMPTION' as StockMovementType, quantity:c.quantity })), { sku:job.productSku, type:'PRODUCTION_OUTPUT' as StockMovementType, quantity:job.actualGoodOutputQty }];
    const manifestState = postingManifestState(job.id, expectedPosting);
    if (manifestState === 'partial') return { success:false, error:'Production posting is incomplete/inconsistent. Stop entry and restore the last known-good backup.' };
    if (job.stockPostingApplied || manifestState === 'complete') {
      if (manifestState !== 'complete') return { success:false, error:'Production summary says stock was posted but the exact ledger manifest is missing. Stop entry and restore backup.' };
      updateProductionJob(jobId, (j) => ({ ...j, status: 'RECONCILED', stockPostingApplied: true, reconciledAt: j.reconciledAt || new Date().toISOString() }));
      return { success: true };
    }
    const bom = bomDefinitions.find((b) => b.id === job.bomId);
    if (!bom || bom.productSku !== job.productSku) return { success: false, error: 'Production BOM is missing or does not match the output SKU.' };
    const moves: PendingStockMove[] = [
      ...job.actualConsumptions.map((c) => ({ sku: c.sku, qty: -c.quantity, type: 'PRODUCTION_CONSUMPTION' as const, operator: job.operator, referenceId: job.id, referenceType: 'production' as const, notes: `Actual material consumption for production ${job.id}` })),
      { sku: job.productSku, qty: job.actualGoodOutputQty, type: 'PRODUCTION_OUTPUT', operator: job.operator, referenceId: job.id, referenceType: 'production', notes: `Actual good output from production ${job.id}` },
    ];
    const result = applyStockMoves(moves, inventoryRef.current);
    if (!result.success) return result;
    updateProductionJob(jobId, (j) => ({ ...j, status: 'RECONCILED', stockPostingApplied: true, reconciledAt: new Date().toISOString() }));
    return { success: true };
  };
  const closeProductionJob = (jobId: string): StockMutationResult => { captureAuditActor(jobId);
    const job = productionJobsRef.current.find((j) => j.id === jobId);
    if (!job || job.status !== 'RECONCILED') return { success: false, error: 'Only RECONCILED jobs can be closed.' };
    updateProductionJob(jobId, (j) => ({ ...j, status: 'CLOSED', closedAt: new Date().toISOString() })); return { success: true };
  };
  const cancelProductionJob = (jobId: string): StockMutationResult => { captureAuditActor(jobId);
    const job = productionJobsRef.current.find((j) => j.id === jobId);
    if (!job || job.status !== 'PLANNED') return { success: false, error: 'Only PLANNED jobs can be cancelled.' };
    updateProductionJob(jobId, (j) => ({ ...j, status: 'CANCELLED' })); return { success: true };
  };

  const updateBlendingBatch = (batchId: string, updater: (batch: BlendingBatch) => BlendingBatch) => {
    const next = blendingBatchesRef.current.map((b) => b.id === batchId ? updater(b) : b); blendingBatchesRef.current = next; setBlendingBatches(next);
  };
  const addBlendingBatch = (batch: BlendingBatch): StockMutationResult => { captureAuditActor(batch.id);
    if (blendingBatchesRef.current.some((b) => b.id === batch.id)) return { success:false, error:`Blending batch ${batch.id} already exists.` };
    if (!batch.outputSku || !inventoryRef.current.some((i) => i.sku === batch.outputSku)) return { success:false, error:'Select a valid output inventory SKU.' };
    if (!batch.ingredients.length || batch.ingredients.some((i) => !i.sku || !Number.isFinite(i.plannedQuantity) || i.plannedQuantity <= 0 || !inventoryRef.current.some(x => x.sku === i.sku))) return { success:false, error:'Add at least one valid ingredient with quantity greater than zero.' };
    const next=[batch,...blendingBatchesRef.current]; blendingBatchesRef.current=next; setBlendingBatches(next); return {success:true};
  };
  const startBlendingBatch = (batchId:string):StockMutationResult => { captureAuditActor(batchId); const b=blendingBatchesRef.current.find((x)=>x.id===batchId); if(!b)return{success:false,error:'Blending batch not found.'}; if(b.status!=='PLANNED')return{success:false,error:'Only PLANNED batches can start.'}; updateBlendingBatch(batchId,(x)=>({...x,status:'IN_PROGRESS',startedAt:new Date().toISOString()})); return{success:true}; };
  const completeBlendingBatch = (batchId:string,data:{actualOutputKg:number;ingredients:BlendingIngredient[]}):StockMutationResult => { captureAuditActor(batchId); const b=blendingBatchesRef.current.find((x)=>x.id===batchId); if(!b)return{success:false,error:'Blending batch not found.'}; if(b.status!=='IN_PROGRESS')return{success:false,error:'Only IN_PROGRESS batches can complete.'}; if(!Number.isFinite(data.actualOutputKg)||data.actualOutputKg<=0)return{success:false,error:'Actual blend output must be greater than zero.'}; if(!data.ingredients.length||data.ingredients.some((i)=>!Number.isFinite(i.actualQuantity)||i.actualQuantity<=0))return{success:false,error:'Every ingredient actual consumption must be greater than zero.'}; updateBlendingBatch(batchId,(x)=>({...x,status:'COMPLETED',actualOutputKg:data.actualOutputKg,ingredients:data.ingredients,completedAt:new Date().toISOString()})); return{success:true}; };
  const reconcileBlendingBatch = (batchId:string):StockMutationResult => { captureAuditActor(batchId);
    const b=blendingBatchesRef.current.find((x)=>x.id===batchId); if(!b)return{success:false,error:'Blending batch not found.'}; if(b.status!=='COMPLETED')return{success:false,error:'Only COMPLETED batches can reconcile.'};
    const expectedPosting=[...b.ingredients.map(i=>({sku:i.sku,type:'BLENDING_CONSUMPTION' as StockMovementType,quantity:i.actualQuantity})),{sku:b.outputSku,type:'BLENDING_OUTPUT' as StockMovementType,quantity:b.actualOutputKg}];
    const manifestState=postingManifestState(batchId,expectedPosting);
    if(manifestState==='partial')return{success:false,error:'Blending posting is incomplete/inconsistent. Stop entry and restore the last known-good backup.'};
    if(b.stockPostingApplied||manifestState==='complete'){ if(manifestState!=='complete')return{success:false,error:'Blending summary says stock was posted but the exact ledger manifest is missing. Stop entry and restore backup.'}; updateBlendingBatch(batchId,(x)=>({...x,status:'RECONCILED',stockPostingApplied:true,reconciledAt:x.reconciledAt||new Date().toISOString()})); return{success:true}; }
    const moves:PendingStockMove[]=[...b.ingredients.map((i)=>({sku:i.sku,qty:-i.actualQuantity,type:'BLENDING_CONSUMPTION' as const,operator:b.operator,referenceId:b.id,referenceType:'blending' as const,notes:`Actual blending consumption for ${b.outputName}`})),{sku:b.outputSku,qty:b.actualOutputKg,type:'BLENDING_OUTPUT' as const,operator:b.operator,referenceId:b.id,referenceType:'blending' as const,notes:`Actual blended bulk output: ${b.outputName}`}];
    const result=applyStockMoves(moves,inventoryRef.current); if(!result.success)return result; updateBlendingBatch(batchId,(x)=>({...x,status:'RECONCILED',stockPostingApplied:true,reconciledAt:new Date().toISOString()})); return{success:true};
  };
  const closeBlendingBatch=(batchId:string):StockMutationResult=>{const b=blendingBatchesRef.current.find((x)=>x.id===batchId);if(!b)return{success:false,error:'Blending batch not found.'};if(b.status!=='RECONCILED')return{success:false,error:'Only RECONCILED batches can close.'};updateBlendingBatch(batchId,(x)=>({...x,status:'CLOSED',closedAt:new Date().toISOString()}));return{success:true};};
  const cancelBlendingBatch=(batchId:string):StockMutationResult=>{const b=blendingBatchesRef.current.find((x)=>x.id===batchId);if(!b)return{success:false,error:'Blending batch not found.'};if(b.status!=='PLANNED')return{success:false,error:'Only PLANNED batches can cancel.'};updateBlendingBatch(batchId,(x)=>({...x,status:'CANCELLED'}));return{success:true};};

  const addPurchaseBill = (bill: PurchaseBill): StockMutationResult => { captureAuditActor(bill.id);
    const lineItems = bill.lineItems ?? [];
    if (lineItems.length === 0) return { success: false, error: 'Purchase requires at least one explicit line item.' };
    if (lineItems.some((li) => !li.sku || !inventoryRef.current.some((i) => i.sku === li.sku) || !Number.isFinite(li.quantity) || li.quantity <= 0 || (li.unitCost !== undefined && (!Number.isFinite(li.unitCost) || li.unitCost < 0)))) return { success: false, error: 'Every purchase line requires an existing SKU, finite quantity greater than zero, and non-negative unit cost.' };
    if (!Number.isFinite(bill.totalAmount) || bill.totalAmount < 0) return { success: false, error: 'Purchase total must be a valid non-negative amount.' };
    if (purchasesRef.current.some((p) => p.id === bill.id)) return { success: false, error: `Purchase ${bill.id} already exists.` };

    const totalAmount = Math.round(bill.totalAmount * 100) / 100;
    const paidAmount = Math.max(0, Math.round((bill.paidAmount || 0) * 100) / 100);
    if (paidAmount > totalAmount) return { success: false, error: 'Paid amount cannot exceed bill total.' };
    const balanceDue = Math.round((totalAmount - paidAmount) * 100) / 100;
    const paymentStatus: PurchaseBill['paymentStatus'] = balanceDue <= 0 ? 'Paid' : paidAmount > 0 ? 'Partial' : 'Unpaid';
    let normalizedBill: PurchaseBill = { ...bill, totalAmount, paidAmount, balanceDue, paymentStatus, lineItems, stockReceiptApplied: false };

    if (bill.deliveryStatus === 'Received') {
      const ledgerExists = transactionsRef.current.some((t) => t.referenceId === bill.id && t.type === 'PURCHASE_IN');
      if (!ledgerExists) {
        const result = applyStockMoves(lineItems.map((li) => ({ sku: li.sku, qty: li.quantity, type: 'PURCHASE_IN' as const, operator: 'Nooruddin Owner', referenceId: bill.id, referenceType: 'purchase' as const, notes: `Purchase inward from ${bill.supplierName}` })), inventoryRef.current);
        if (!result.success) return result;
      }
      normalizedBill = { ...normalizedBill, stockReceiptApplied: true };
    }
    const next = [normalizedBill, ...purchasesRef.current]; purchasesRef.current = next; setPurchases(next);
    return { success: true };
  };

  const receivePurchaseItems = (purchaseId: string, operator: string): StockMutationResult => { captureAuditActor(purchaseId);
    const purchase = purchasesRef.current.find((p) => p.id === purchaseId);
    if (!purchase) return { success: false, error: `Purchase ${purchaseId} not found.` };
    const expectedPosting = (purchase.lineItems || []).map(li => ({ sku:li.sku, type:'PURCHASE_IN' as StockMovementType, quantity:li.quantity }));
    const manifestState = postingManifestState(purchaseId, expectedPosting);
    if (manifestState === 'partial') return { success:false, error:'Purchase receipt ledger is incomplete/inconsistent. Stop entry and restore the last known-good backup.' };
    if (purchase.stockReceiptApplied || manifestState === 'complete') {
      if (manifestState !== 'complete') return { success:false, error:'Purchase summary says stock was received but the exact receipt ledger is missing. Stop entry and restore backup.' };
      if (!purchase.stockReceiptApplied || purchase.deliveryStatus !== 'Received') {
        const next = purchasesRef.current.map((p) => p.id === purchaseId ? { ...p, deliveryStatus: 'Received' as const, stockReceiptApplied: true } : p); purchasesRef.current = next; setPurchases(next);
      }
      return { success: true };
    }
    if (!purchase.lineItems?.length) return { success: false, error: 'Purchase has no explicit line items to receive.' };
    const result = applyStockMoves(purchase.lineItems.map((li) => ({ sku: li.sku, qty: li.quantity, type: 'PURCHASE_IN' as const, operator, referenceId: purchase.id, referenceType: 'purchase' as const, notes: `Purchase inward from ${purchase.supplierName}` })), inventoryRef.current);
    if (!result.success) return result;
    const next = purchasesRef.current.map((p) => p.id === purchaseId ? { ...p, deliveryStatus: 'Received' as const, stockReceiptApplied: true } : p); purchasesRef.current = next; setPurchases(next);
    return { success: true };
  };

  const recordPurchasePayment = (purchaseId: string, amount: number, metadata: { id: string; paymentDate: string; paymentMethod: string; referenceNumber?: string; notes?: string; }): StockMutationResult => { captureAuditActor(metadata.id);
    if (purchasePaymentsRef.current.some((p) => p.id === metadata.id)) return { success: false, error: 'This supplier payment has already been recorded.' };
    const purchase = purchasesRef.current.find((p) => p.id === purchaseId);
    if (!purchase) return { success: false, error: `Purchase ${purchaseId} not found.` };
    const roundedAmount = Math.round(amount * 100) / 100;
    if (!Number.isFinite(roundedAmount) || roundedAmount <= 0) return { success: false, error: 'Payment amount must be greater than zero.' };
    const total = Math.round(purchase.totalAmount * 100) / 100;
    const currentPaid = Math.round((purchase.paidAmount || 0) * 100) / 100;
    const currentBalance = Math.round((total - currentPaid) * 100) / 100;
    if (currentBalance <= 0) return { success: false, error: `Purchase ${purchaseId} is already fully paid.` };
    if (roundedAmount > currentBalance) return { success: false, error: `Payment exceeds remaining balance of ₹${currentBalance.toFixed(2)}.` };
    const paidAmount = Math.round((currentPaid + roundedAmount) * 100) / 100;
    const balanceDue = Math.round((total - paidAmount) * 100) / 100;
    const paymentStatus: PurchaseBill['paymentStatus'] = balanceDue <= 0 ? 'Paid' : paidAmount > 0 ? 'Partial' : 'Unpaid';
    const payment: PurchasePayment = { id: metadata.id, purchaseId, supplierName: purchase.supplierName, amount: roundedAmount, paymentDate: metadata.paymentDate, paymentMethod: metadata.paymentMethod, referenceNumber: metadata.referenceNumber, notes: metadata.notes, createdAt: new Date().toISOString() };
    const nextPurchases = purchasesRef.current.map((p) => p.id === purchaseId ? { ...p, paidAmount, balanceDue, paymentStatus } : p);
    const nextPayments = [payment, ...purchasePaymentsRef.current];
    purchasesRef.current = nextPurchases; purchasePaymentsRef.current = nextPayments; setPurchases(nextPurchases); setPurchasePayments(nextPayments);
    return { success: true };
  };

  const addSalesInvoice = (invoice: SalesInvoice): StockMutationResult => { captureAuditActor(invoice.id);
    if (salesRef.current.some((sale) => sale.id === invoice.id)) {
      return { success: false, error: `Sales invoice ${invoice.id} already exists.` };
    }
    const lineItems = invoice.lineItems ?? [];
    if (!Number.isFinite(invoice.totalAmount) || invoice.totalAmount < 0) return { success: false, error: 'Invoice total must be a finite non-negative amount.' };
    if (!Number.isFinite(invoice.paidAmount || 0) || (invoice.paidAmount || 0) < 0 || (invoice.paidAmount || 0) > invoice.totalAmount) return { success: false, error: 'Paid amount must be between zero and invoice total.' };
    if (lineItems.some(li => !li.sku || !inventoryRef.current.some(i => i.sku === li.sku) || !Number.isFinite(li.quantity) || li.quantity <= 0)) return { success: false, error: 'Every sales line requires an existing SKU and a finite quantity greater than zero.' };
    const saleStockAlreadyPosted = transactionsRef.current.some(
      (txn) => txn.referenceId === invoice.id && txn.type === 'SALE_OUT'
    );

    // Deduct only explicit product line items (service-only invoices skip stock)
    if (lineItems.length > 0 && !saleStockAlreadyPosted) {
      const moves: PendingStockMove[] = lineItems.map((li) => ({
        sku: li.sku,
        qty: -li.quantity,
        type: 'SALE_OUT' as const,
        operator: 'Nooruddin Owner',
        referenceId: invoice.id,
        referenceType: 'sale' as const,
        notes: `Sale to ${invoice.customerName}`,
      }));

      const stockResult = applyStockMoves(moves, inventoryRef.current);
      if (!stockResult.success) {
        return stockResult;
      }
    }

    const totalAmount = Math.round(invoice.totalAmount * 100) / 100;
    const paidAmount = Math.round((invoice.paidAmount || 0) * 100) / 100;
    const balanceDue = Math.round((totalAmount - paidAmount) * 100) / 100;
    
    let status = invoice.status;
    if (paidAmount === 0) status = 'Unpaid';
    else if (balanceDue <= 0) status = 'Paid';
    else status = 'Partial';

    const normalizedInvoice: SalesInvoice = {
      ...invoice,
      totalAmount,
      paidAmount,
      balanceDue,
      status,
      lineItems,
    };

    setSales((prev) => {
      const next = [normalizedInvoice, ...prev];
      salesRef.current = next;
      return next;
    });
    return { success: true };
  };

  const recordInvoicePayment = (
    invoiceId: string,
    amount: number,
    metadata: {
      id: string;
      paymentDate: string;
      paymentMethod: string;
      referenceNumber?: string;
      notes?: string;
    }
  ): StockMutationResult => { captureAuditActor(metadata.id);
    // 1. Idempotency Check
    const paymentExists = paymentsRef.current.some((p) => p.id === metadata.id);
    if (paymentExists) {
      return { success: true }; // Safely ignore duplicate submission
    }

    // 2. Validate invoice exists
    const invoiceIndex = salesRef.current.findIndex((inv) => inv.id === invoiceId);
    if (invoiceIndex === -1) {
      return { success: false, error: `Sales invoice ${invoiceId} not found.` };
    }
    const invoice = salesRef.current[invoiceIndex];

    // 3. Validate payment amount
    if (!Number.isFinite(amount) || amount <= 0) {
      return { success: false, error: 'Payment amount must be greater than zero.' };
    }

    // Round values to 2 decimal places to prevent floating-point errors
    const roundedAmount = Math.round(amount * 100) / 100;
    const currentPaid = Math.round(invoice.paidAmount * 100) / 100;
    const total = Math.round(invoice.totalAmount * 100) / 100;
    const balanceDue = Math.round((total - currentPaid) * 100) / 100;

    // 4. Validate payment does not exceed current balance
    if (balanceDue <= 0) {
      return { success: false, error: `Invoice ${invoiceId} is already fully paid.` };
    }
    if (roundedAmount > balanceDue) {
      return {
        success: false,
        error: `Payment of ₹${roundedAmount.toFixed(2)} exceeds the remaining balance due of ₹${balanceDue.toFixed(2)}.`
      };
    }

    // 5. Calculate new paid amount and balance due
    const newPaidAmount = Math.round((currentPaid + roundedAmount) * 100) / 100;
    const newBalanceDue = Math.round((total - newPaidAmount) * 100) / 100;

    // Determine status
    let newStatus: SalesInvoice['status'] = 'Unpaid';
    if (newPaidAmount === 0) {
      newStatus = 'Unpaid';
    } else if (newBalanceDue <= 0) {
      newStatus = 'Paid';
    } else {
      newStatus = 'Partial';
    }

    // 6. Create payment record
    const newPayment: InvoicePayment = {
      id: metadata.id,
      invoiceId,
      customerName: invoice.customerName,
      amount: roundedAmount,
      paymentDate: metadata.paymentDate,
      paymentMethod: metadata.paymentMethod,
      referenceNumber: metadata.referenceNumber,
      notes: metadata.notes,
      createdAt: new Date().toISOString(),
    };

    // 7. Update states atomically
    const updatedInvoice: SalesInvoice = {
      ...invoice,
      paidAmount: newPaidAmount,
      balanceDue: newBalanceDue,
      status: newStatus,
    };

    const nextSales = salesRef.current.map((inv) =>
      inv.id === invoiceId ? updatedInvoice : inv
    );

    // Sync linked grinding job chargePaymentStatus in the state as well
    if (invoice.grindingJobId) {
      let nextGrindingChargeStatus: GrindingJob['chargePaymentStatus'] = 'Unpaid';
      if (newStatus === 'Paid') {
        nextGrindingChargeStatus = 'Paid';
      } else if (newStatus === 'Partial') {
        nextGrindingChargeStatus = 'Partial';
      }

      setGrindingJobs((prev) =>
        prev.map((job) =>
          job.id === invoice.grindingJobId
            ? { ...job, chargePaymentStatus: nextGrindingChargeStatus }
            : job
        )
      );
    }

    salesRef.current = nextSales;
    paymentsRef.current = [newPayment, ...paymentsRef.current];

    setSales(nextSales);
    setPayments((prev) => [newPayment, ...prev]);

    return { success: true };
  };

  const addExpense = (expense: ExpenseVoucher): StockMutationResult => { captureAuditActor(expense.id);
    if (expensesRef.current.some((e) => e.id === expense.id)) return { success: false, error: 'Duplicate expense voucher ID.' };
    if (!Number.isFinite(expense.amount) || expense.amount <= 0) return { success: false, error: 'Expense amount must be greater than zero.' };
    const normalized = normalizeExpenseVoucher(expense);
    if (!normalized) return { success: false, error: 'Invalid expense voucher.' };
    expensesRef.current = [normalized, ...expensesRef.current]; setExpenses(expensesRef.current); return { success: true };
  };

  const approveExpense = (expenseId: string): StockMutationResult => { captureAuditActor(expenseId);
    const expense = expensesRef.current.find((e) => e.id === expenseId);
    if (!expense) return { success: false, error: 'Expense not found.' };
    if (expense.approvalStatus === 'Rejected') return { success: false, error: 'Rejected expense cannot be approved.' };
    const next = expensesRef.current.map((e) => e.id === expenseId ? { ...e, approvalStatus: 'Approved' as const } : e); expensesRef.current = next; setExpenses(next); return { success: true };
  };
  const rejectExpense = (expenseId: string): StockMutationResult => { captureAuditActor(expenseId);
    const expense = expensesRef.current.find((e) => e.id === expenseId);
    if (!expense) return { success: false, error: 'Expense not found.' };
    if (expense.paidAmount > 0) return { success: false, error: 'Paid or partially paid expense cannot be rejected.' };
    const next = expensesRef.current.map((e) => e.id === expenseId ? { ...e, approvalStatus: 'Rejected' as const } : e); expensesRef.current = next; setExpenses(next); return { success: true };
  };
  const recordExpensePayment = (expenseId: string, amount: number, metadata: { id: string; paymentDate: string; paymentMethod: string; referenceNumber?: string; notes?: string; }): StockMutationResult => { captureAuditActor(metadata.id);
    const expense = expensesRef.current.find((e) => e.id === expenseId);
    if (!expense) return { success: false, error: 'Expense not found.' };
    if (expense.approvalStatus !== 'Approved') return { success: false, error: 'Only approved expenses can be paid.' };
    if (expensePaymentsRef.current.some((p) => p.id === metadata.id)) return { success: false, error: 'Duplicate expense payment ID.' };
    const rounded = Math.round(amount * 100) / 100; if (!Number.isFinite(rounded) || rounded <= 0) return { success: false, error: 'Payment amount must be greater than zero.' };
    if (rounded > expense.balanceDue) return { success: false, error: 'Payment exceeds expense balance due.' };
    const paidAmount = Math.round((expense.paidAmount + rounded) * 100) / 100; const balanceDue = Math.round((expense.amount - paidAmount) * 100) / 100;
    const paymentStatus: ExpenseVoucher['paymentStatus'] = balanceDue === 0 ? 'Paid' : 'Partial';
    const payment: ExpensePayment = { ...metadata, expenseId, amount: rounded, createdAt: new Date().toISOString() };
    const nextExpenses = expensesRef.current.map((e) => e.id === expenseId ? { ...e, paidAmount, balanceDue, paymentStatus } : e);
    expensesRef.current = nextExpenses; expensePaymentsRef.current = [payment, ...expensePaymentsRef.current]; setExpenses(nextExpenses); setExpensePayments(expensePaymentsRef.current); return { success: true };
  };

  const addSystemUser = (user: SystemUser): StockMutationResult => { captureAuditActor(user.id);
    const name = user.name.trim(); const role = user.role.trim();
    if (!name || !role) return { success: false, error: 'User name and role are required.' };
    if (systemUsersRef.current.some(u => u.name.toLowerCase() === name.toLowerCase())) return { success: false, error: 'A user with this name already exists.' };
    setSystemUsers(prev => [...prev, { ...user, name, role }]); return { success: true };
  };
  const updateSystemUser = (id: string, updates: Pick<SystemUser, 'name'|'role'|'status'>): StockMutationResult => { captureAuditActor(id);
    const name = updates.name.trim(); const role = updates.role.trim();
    if (!name || !role) return { success: false, error: 'User name and role are required.' };
    if (systemUsersRef.current.some(u => u.id !== id && u.name.toLowerCase() === name.toLowerCase())) return { success: false, error: 'A user with this name already exists.' };
    if (updates.status === 'Inactive' && systemUsersRef.current.filter(u => u.status === 'Active' && u.id !== id).length === 0) return { success: false, error: 'At least one active user is required.' };
    setSystemUsers(prev => prev.map(u => u.id === id ? { ...u, ...updates, name, role } : u)); return { success: true };
  };

  const addCustomer = async (customer: Customer): Promise<StockMutationResult> => {
    captureAuditActor(customer.id);
    if (!customer.id.trim() || !customer.companyName.trim() || !customer.contactPerson.trim()) return { success: false, error: 'Customer ID, company name, and contact person are required.' };
    if (customersRef.current.some((existing) => existing.id === customer.id)) return { success: false, error: `Customer ID ${customer.id} already exists.` };

    // Phase 18C.1: cloud mode writes the customer row durably BEFORE mutating React state.
    // Never report success from a local-only state change when Supabase mode is active.
    if (cloudMode) {
      if (!supabase || !auth.organizationId) return { success: false, error: 'Cloud customer save is unavailable. Sign in again and retry.' };
      const { error } = await supabase.rpc('create_devnoor_customer', {
        p_organization_id: auth.organizationId,
        p_legacy_id: customer.id.trim(),
        p_name: customer.companyName.trim(),
        p_phone: customer.phone || null,
        p_email: customer.email || null,
        p_address: null,
        p_status: customer.status === 'Inactive' ? 'INACTIVE' : 'ACTIVE'
      });
      if (error) {
        setCloudPersistenceError(`Customer save failed: ${error.message}`);
        setStorageHealthy(false);
        return { success: false, error: `Customer was not saved to Supabase: ${error.message}` };
      }
    }

    setCustomers((prev) => [...prev, customer]);
    return { success: true };
  };

  const addSupplier = (supplier: Supplier): StockMutationResult => { captureAuditActor(supplier.id);
    if (!supplier.id.trim() || !supplier.vendorName.trim() || !supplier.representative.trim() || !Number.isFinite(supplier.leadTime) || supplier.leadTime < 0) return { success: false, error: 'Supplier identity and lead time are invalid.' };
    if (suppliersRef.current.some((existing) => existing.id === supplier.id)) return { success: false, error: `Supplier ID ${supplier.id} already exists.` };
    setSuppliers((prev) => [...prev, supplier]); return { success: true };
  };

  // 8. Dynamic read-time derivations for customers and grinding jobs
  const derivedCustomers = customers.map((c) => {
    const customerInvoices = sales.filter((s) => s.customerName === c.companyName);
    const outstanding = customerInvoices.reduce((sum, inv) => {
      const balance = inv.balanceDue !== undefined ? inv.balanceDue : (inv.totalAmount - inv.paidAmount);
      return sum + balance;
    }, 0);
    return {
      ...c,
      outstandingBalance: Math.round(outstanding * 100) / 100,
    };
  });

  const derivedGrindingJobs = grindingJobs.map((job) => {
    if (job.chargeInvoiceId) {
      const linkedInvoice = sales.find((s) => s.id === job.chargeInvoiceId);
      if (linkedInvoice) {
        let chargePaymentStatus: GrindingJob['chargePaymentStatus'] = 'Unpaid';
        if (linkedInvoice.status === 'Paid') {
          chargePaymentStatus = 'Paid';
        } else if (linkedInvoice.status === 'Partial') {
          chargePaymentStatus = 'Partial';
        }
        return { ...job, chargePaymentStatus };
      }
    }
    return job;
  });

  return (
    <AppContext.Provider value={{
      inventory,
      grindingJobs: derivedGrindingJobs,
      productionJobs,
      blendingBatches,
      bomDefinitions,
      purchases,
      sales,
      payments,
      purchasePayments,
      expenses,
      expensePayments,
      customers: derivedCustomers,
      suppliers,
      transactions,
      auditEvents,
      activeOperator,
      systemUsers,
      masterOptions,
      companyProfile,
      storageHealthy,
      persistenceError: cloudPersistenceError,
      activeMasterOptions,
      addMasterOption,
      updateMasterOptionStatus,
      updateCompanyProfile,
      setActiveOperator,
      addSystemUser,
      updateSystemUser,
      addInventoryItem,
      adjustStock,
      addGrindingJob,
      startGrindingJob,
      completeGrindingJob,
      reconcileGrindingJob,
      closeGrindingJob,
      cancelGrindingJob,
      addProductionJob,
      startProductionJob,
      pauseProductionJob,
      resumeProductionJob,
      completeProductionJob,
      reconcileProductionJob,
      closeProductionJob,
      cancelProductionJob,
      addBlendingBatch,
      startBlendingBatch,
      completeBlendingBatch,
      reconcileBlendingBatch,
      closeBlendingBatch,
      cancelBlendingBatch,
      addPurchaseBill,
      receivePurchaseItems,
      recordPurchasePayment,
      addSalesInvoice,
      recordInvoicePayment,
      addExpense,
      approveExpense,
      rejectExpense,
      recordExpensePayment,
      addCustomer,
      addSupplier
    }}>
      {children}
    </AppContext.Provider>
  );
};
