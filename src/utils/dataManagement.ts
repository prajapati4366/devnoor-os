import type { InventoryItem, Customer, Supplier, SystemUser, MasterOption } from '../types';
import {
  STORAGE_KEYS, DURABLE_STATE_KEY, DURABLE_PREVIOUS_KEY, readDurableData, normalizeInventoryItem, normalizeStockTransaction, normalizePurchaseBill, normalizeSalesInvoice,
  normalizeGrindingJob, normalizeInvoicePayment, normalizePurchasePayment, normalizeProductionJob,
  normalizeBlendingBatch, normalizeExpenseVoucher, normalizeExpensePayment, normalizeAuditEvent,
} from './persistence';

export const BACKUP_SYSTEM = 'DEVNOOR_OS';
export const BACKUP_SCHEMA_VERSION = 1;
export type BackupData = Record<keyof typeof STORAGE_KEYS, unknown>;
export interface DevnoorBackup { system: typeof BACKUP_SYSTEM; schemaVersion: number; exportedAt: string; data: BackupData }

const scalarKeys = new Set<keyof typeof STORAGE_KEYS>(['activeOperator','companyProfile']);
const arrayKeys = Object.keys(STORAGE_KEYS).filter(k => !scalarKeys.has(k as keyof typeof STORAGE_KEYS)) as (keyof typeof STORAGE_KEYS)[];
const parseKey = (key: keyof typeof STORAGE_KEYS): unknown => {
  const raw = localStorage.getItem(STORAGE_KEYS[key]);
  if (raw === null) return key === 'activeOperator' ? '' : key === 'companyProfile' ? {} : [];
  try { return JSON.parse(raw); } catch { return key === 'activeOperator' ? raw : key === 'companyProfile' ? {} : []; }
};

export function createFullBackup(): DevnoorBackup {
  const data = {} as BackupData;
  const durable = readDurableData();
  (Object.keys(STORAGE_KEYS) as (keyof typeof STORAGE_KEYS)[]).forEach(k => { data[k] = durable && STORAGE_KEYS[k] in durable ? durable[STORAGE_KEYS[k]] : parseKey(k); });
  return { system: BACKUP_SYSTEM, schemaVersion: BACKUP_SCHEMA_VERSION, exportedAt: new Date().toISOString(), data };
}

const validInventory=(x:unknown):x is InventoryItem=>normalizeInventoryItem(x)!==null;
const validCustomer=(x:unknown):x is Customer=>!!x&&typeof x==='object'&&typeof (x as Customer).id==='string'&&typeof (x as Customer).companyName==='string';
const validSupplier=(x:unknown):x is Supplier=>!!x&&typeof x==='object'&&typeof (x as Supplier).id==='string'&&typeof (x as Supplier).vendorName==='string';
const validMaster=(x:unknown):x is MasterOption=>!!x&&typeof x==='object'&&typeof (x as MasterOption).id==='string'&&typeof (x as MasterOption).name==='string'&&['paymentMethod','inventoryCategory','unit','expenseCategory','productionLine'].includes((x as MasterOption).type)&&((x as MasterOption).status==='Active'||(x as MasterOption).status==='Inactive');
const validUser=(x:unknown):x is SystemUser=>!!x&&typeof x==='object'&&typeof (x as SystemUser).id==='string'&&typeof (x as SystemUser).name==='string'&&((x as SystemUser).status==='Active'||(x as SystemUser).status==='Inactive');
const normalizers: Partial<Record<keyof typeof STORAGE_KEYS,(x:unknown)=>unknown|null>> = {
  stockTransactions: normalizeStockTransaction, grindingJobs: normalizeGrindingJob, productionJobs: normalizeProductionJob,
  blendingBatches: normalizeBlendingBatch, purchases: normalizePurchaseBill, sales: normalizeSalesInvoice,
  payments: normalizeInvoicePayment, purchasePayments: normalizePurchasePayment, expenses: normalizeExpenseVoucher,
  expensePayments: normalizeExpensePayment, auditEvents: normalizeAuditEvent,
};

export function validateBackup(raw: unknown): { ok: true; backup: DevnoorBackup; summary: Record<string, number|string> } | { ok:false; error:string } {
  if (!raw || typeof raw !== 'object') return {ok:false,error:'Backup is not a valid JSON object.'};
  const b=raw as Partial<DevnoorBackup>;
  if(b.system!==BACKUP_SYSTEM) return {ok:false,error:'This file is not a DEVNOOR OS backup.'};
  if(b.schemaVersion!==BACKUP_SCHEMA_VERSION) return {ok:false,error:`Unsupported backup schema version: ${String(b.schemaVersion)}.`};
  if(!b.data||typeof b.data!=='object') return {ok:false,error:'Backup data section is missing.'};
  // Phase 14 compatibility: Phase 13 backups predate master configuration. Add safe defaults before atomic validation.
  const data=b.data as Record<string,unknown>;
  if(!('masterOptions' in data)) data.masterOptions=[
    ...['Bank Transfer','UPI','Cash','Cheque','Company Card','Other'].map((name,i)=>({id:`M-PAY-${i}`,type:'paymentMethod',name,status:'Active',createdAt:new Date().toISOString()})),
    ...['Raw Spices','Ground Powders','Finished Goods','Packaging Materials','Processing Materials'].map((name,i)=>({id:`M-CAT-${i}`,type:'inventoryCategory',name,status:'Active',createdAt:new Date().toISOString()})),
    ...['kg','g','L','pcs','packets'].map((name,i)=>({id:`M-UNIT-${i}`,type:'unit',name,status:'Active',createdAt:new Date().toISOString()})),
    ...['Utilities','Logistics','Payroll','Maintenance','Administrative','Other'].map((name,i)=>({id:`M-EXP-${i}`,type:'expenseCategory',name,status:'Active',createdAt:new Date().toISOString()})),
    ...['Packing Line 1','Packing Line 2'].map((name,i)=>({id:`M-LINE-${i}`,type:'productionLine',name,status:'Active',createdAt:new Date().toISOString()})),
  ];
  if(!('companyProfile' in data)) data.companyProfile={companyName:'DEVNOOR Masala',displayName:'DEVNOOR OS'};
  for(const key of Object.keys(STORAGE_KEYS) as (keyof typeof STORAGE_KEYS)[]) if(!(key in b.data)) return {ok:false,error:`Required dataset is missing: ${key}. Restore rejected.`};
  for(const key of arrayKeys) if(!Array.isArray(b.data[key])) return {ok:false,error:`Dataset ${key} must be an array. Restore rejected.`};
  const checks:[keyof typeof STORAGE_KEYS,(x:unknown)=>boolean][]=[['inventory',validInventory],['customers',validCustomer],['suppliers',validSupplier],['systemUsers',validUser],['masterOptions',validMaster]];
  for(const [key,fn] of checks) if((b.data[key] as unknown[]).some(x=>!fn(x))) return {ok:false,error:`Dataset ${key} contains invalid records. Restore rejected.`};
  for(const [key,normalize] of Object.entries(normalizers) as [keyof typeof STORAGE_KEYS,(x:unknown)=>unknown|null][]) if((b.data[key] as unknown[]).some(x=>normalize(x)===null)) return {ok:false,error:`Dataset ${key} contains invalid records. Restore rejected.`};
  const duplicate = (values:string[]) => values.some((v,i) => values.indexOf(v) !== i);
  const idDatasets: (keyof typeof STORAGE_KEYS)[] = ['stockTransactions','grindingJobs','productionJobs','blendingBatches','purchases','sales','expenses','payments','purchasePayments','expensePayments','auditEvents'];
  for (const key of idDatasets) {
    const ids=(b.data[key] as any[]).map(x=>typeof x?.id==='string'?x.id:'');
    if (ids.some(id=>!id) || duplicate(ids)) return {ok:false,error:`Dataset ${key} contains missing or duplicate IDs. Restore rejected.`};
  }
  const inv = b.data.inventory as InventoryItem[];
  if (duplicate(inv.map(x=>x.sku.trim().toUpperCase()))) return {ok:false,error:'Inventory contains duplicate SKUs. Restore rejected.'};
  if (duplicate((b.data.customers as Customer[]).map(x=>x.id)) || duplicate((b.data.suppliers as Supplier[]).map(x=>x.id)) || duplicate((b.data.systemUsers as SystemUser[]).map(x=>x.id))) return {ok:false,error:'Customer, supplier, or user IDs contain duplicates. Restore rejected.'};
  const masters=b.data.masterOptions as MasterOption[];
  if(duplicate(masters.map(x=>x.id))||duplicate(masters.map(x=>`${x.type}:${x.name.trim().toLowerCase()}`))) return {ok:false,error:'Master configuration contains duplicate IDs or names. Restore rejected.'};
  const skuSet=new Set(inv.map(x=>x.sku));
  if((b.data.stockTransactions as any[]).some(t=>!skuSet.has(t.sku))) return {ok:false,error:'Stock ledger references a missing inventory SKU. Restore rejected.'};
  const purchaseIds=new Set((b.data.purchases as any[]).map(x=>x.id));
  const salesIds=new Set((b.data.sales as any[]).map(x=>x.id));
  const expenseIds=new Set((b.data.expenses as any[]).map(x=>x.id));
  if((b.data.purchasePayments as any[]).some(x=>!purchaseIds.has(x.purchaseId))||(b.data.payments as any[]).some(x=>!salesIds.has(x.invoiceId))||(b.data.expensePayments as any[]).some(x=>!expenseIds.has(x.expenseId))) return {ok:false,error:'Payment ledger contains orphan references. Restore rejected.'};
  if(!b.data.companyProfile||typeof b.data.companyProfile!=='object') return {ok:false,error:'Company Profile is invalid.'};
  const users=b.data.systemUsers as SystemUser[]; const active=b.data.activeOperator;
  if(typeof active!=='string'||!active.trim()) return {ok:false,error:'Active User is missing or invalid.'};
  if(!users.some(u=>u.name===active&&u.status==='Active')) return {ok:false,error:'Active User does not match an active User Master record.'};
  const summary:Record<string,number|string>={exportedAt:b.exportedAt||'Unknown'};
  arrayKeys.forEach(k=>summary[k]=(b.data![k] as unknown[]).length);
  return {ok:true,backup:b as DevnoorBackup,summary};
}

export function applyFullRestore(backup: DevnoorBackup): { success: boolean; error?: string } {
  const staged = new Map<string,string>();
  const previous = new Map<string,string|null>();
  try {
    (Object.keys(STORAGE_KEYS) as (keyof typeof STORAGE_KEYS)[]).forEach(k=>{ const key=STORAGE_KEYS[k]; staged.set(key,JSON.stringify(backup.data[k])); previous.set(key,localStorage.getItem(key)); });
    // Preflight quota/privacy check without touching DEVNOOR data.
    const probe='devnoor_os_restore_preflight'; localStorage.setItem(probe,Array.from(staged.values()).join('')); localStorage.removeItem(probe);
    staged.forEach((value,key)=>localStorage.setItem(key,value));
    localStorage.removeItem(DURABLE_STATE_KEY); localStorage.removeItem(DURABLE_PREVIOUS_KEY);
    return { success: true };
  } catch {
    try { previous.forEach((value,key)=>value===null?localStorage.removeItem(key):localStorage.setItem(key,value)); } catch { /* best-effort rollback */ }
    return { success: false, error: 'Restore write failed. Previous DEVNOOR OS data was rolled back where storage allowed.' };
  }
}
export function resetDevnoorData(){ Object.values(STORAGE_KEYS).forEach(k=>localStorage.removeItem(k)); localStorage.removeItem(DURABLE_STATE_KEY); localStorage.removeItem(DURABLE_PREVIOUS_KEY); }
export function downloadText(filename:string,text:string,type:string){const blob=new Blob([text],{type});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=filename;a.click();URL.revokeObjectURL(url)}
