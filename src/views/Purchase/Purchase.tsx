import { createRecordId } from '../../utils/ids';
import React, { useEffect, useState } from 'react';
import { Search, Plus, Eye, CreditCard, PackageCheck } from 'lucide-react';
import { formatINR } from '../../utils/currency';
import { useApp } from '../../context/AppContext';
import { useUX } from '../../components/UX/UXProvider';
import type { PurchaseBill, PurchaseLineItem } from '../../types';
import { useRecordNavigation } from '../../context/RecordNavigation';

export const Purchase: React.FC = () => {
  const { focus } = useRecordNavigation();
  const { notify, confirmAction } = useUX();
  const { purchases, purchasePayments, inventory, addPurchaseBill, receivePurchaseItems, recordPurchasePayment, suppliers, activeMasterOptions } = useApp();
  const [searchTerm, setSearchTerm] = useState('');
  const [deliveryFilter, setDeliveryFilter] = useState('All');
  const [formError, setFormError] = useState('');
  const [isAddBillOpen, setIsAddBillOpen] = useState(false);
  const [selected, setSelected] = useState<PurchaseBill | null>(null);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [actionPending, setActionPending] = useState(false);
  const [paymentId, setPaymentId] = useState('');
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().split('T')[0]);
  const [paymentMethod, setPaymentMethod] = useState('Bank Transfer');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [paymentNotes, setPaymentNotes] = useState('');
  const [supplierName, setSupplierName] = useState('');
  const [deliveryStatus, setDeliveryStatus] = useState<PurchaseBill['deliveryStatus']>('Received');
  const [lineSku, setLineSku] = useState('');
  const [lineQty, setLineQty] = useState('');
  const [lineItems, setLineItems] = useState<PurchaseLineItem[]>([]);
  const purchaseableItems = inventory.filter((i) => i.ownership === 'DEVNOOR');
  const computedTotal = lineItems.reduce((a, li) => a + li.quantity * (li.unitCost ?? 0), 0);

  const addLineItem = () => {
    setFormError(''); const item = purchaseableItems.find(i => i.sku === lineSku); const qty = Number(lineQty);
    if (!item) return setFormError('Select an inventory SKU.');
    if (!Number.isFinite(qty) || qty <= 0) return setFormError('Enter a valid quantity greater than zero.');
    setLineItems(prev => [...prev, { sku:item.sku, itemName:item.name, quantity:qty, unit:item.unit, unitCost:item.price }]); setLineSku(''); setLineQty('');
  };
  const createBill = (e: React.FormEvent) => {
    e.preventDefault(); setFormError('');
    if (!supplierName || !lineItems.length) return setFormError('Select supplier and add at least one explicit line item.');
    const bill: PurchaseBill = { id:createRecordId('BILL'), supplierName, date:new Date().toISOString().split('T')[0], totalAmount:computedTotal, paidAmount:0, balanceDue:computedTotal, deliveryStatus, paymentStatus:'Unpaid', stockReceiptApplied:false, lineItems:[...lineItems] };
    const r=addPurchaseBill(bill); if(!r.success) return setFormError(r.error || 'Purchase could not be saved.');
    setIsAddBillOpen(false); setLineItems([]); setSupplierName(''); setDeliveryStatus('Received'); notify('Purchase bill created.');
  };
  const openPayment = (bill: PurchaseBill) => { setSelected(bill); setPaymentId(createRecordId('PPAY')); setPaymentAmount(''); setReferenceNumber(''); setPaymentNotes(''); setFormError(''); setPaymentOpen(true); };
  const submitPayment = (e: React.FormEvent) => { e.preventDefault(); if(!selected) return; setActionPending(true); setFormError(''); const r=recordPurchasePayment(selected.id, Number(paymentAmount), {id:paymentId,paymentDate,paymentMethod,referenceNumber:referenceNumber||undefined,notes:paymentNotes||undefined}); setActionPending(false); if(!r.success) return setFormError(r.error || 'Payment failed.'); setPaymentOpen(false); setSelected(null); notify('Supplier payment recorded.'); };
  const receive = async (bill: PurchaseBill) => { if(actionPending) return; const ok=await confirmAction({title:'Receive purchase stock?',message:`This will post the explicit line items for ${bill.id} into inventory. This action is protected against duplicate posting.`,confirmLabel:'Receive Stock'}); if(!ok)return; setActionPending(true); setFormError(''); const r=receivePurchaseItems(bill.id,'Nooruddin Owner'); setActionPending(false); if(!r.success){setFormError(r.error || 'Receipt failed.');notify(r.error || 'Receipt failed.','error');return;} notify('Purchase stock received and inventory updated.'); };
  useEffect(()=>{if(focus?.module==='purchase'){const p=purchases.find(x=>x.id===focus.recordId);if(p){setSearchTerm(p.id);setSelected(p)}}},[focus?.nonce,purchases]);
  const filtered=purchases.filter(p=>(p.supplierName.toLowerCase().includes(searchTerm.toLowerCase())||p.id.toLowerCase().includes(searchTerm.toLowerCase()))&&(deliveryFilter==='All'||p.deliveryStatus===deliveryFilter));
  const currentSelected=selected ? purchases.find(p=>p.id===selected.id) ?? selected : null;
  const history=currentSelected ? purchasePayments.filter(p=>p.purchaseId===currentSelected.id) : [];

  return <div className="view-container">
    <div className="view-header-row"><div><h2 className="view-title-text">Purchase Bills</h2><p className="view-desc-text">Inventory procurement, receipts and supplier payables.</p></div><button className="btn-action-primary" onClick={()=>setIsAddBillOpen(true)}><Plus size={16}/> New Purchase</button></div>
    {formError && <div style={errorStyle}>{formError}</div>}
    <div className="kpi-grid"><K title="Total Purchases" value={formatINR(purchases.reduce((a,p)=>a+p.totalAmount,0))}/><K title="Outstanding Payable" value={formatINR(purchases.reduce((a,p)=>a+(p.balanceDue??p.totalAmount),0))}/><K title="Outstanding Bills" value={`${purchases.filter(p=>(p.balanceDue??0)>0).length} Bills`}/></div>
    <div className="filter-strip"><div className="filter-left"><div className="search-field"><Search size={16}/><input placeholder="Search Supplier or Bill ID..." value={searchTerm} onChange={e=>setSearchTerm(e.target.value)}/></div><select className="select-dropdown" value={deliveryFilter} onChange={e=>setDeliveryFilter(e.target.value)}><option value="All">All Deliveries</option><option>Received</option><option>In Transit</option><option>Pending</option></select></div></div>
    <div className="data-grid-panel"><table className="base-table"><thead><tr><th>Bill ID</th><th>Supplier</th><th>Date</th><th>Total</th><th>Paid</th><th>Balance</th><th>Delivery</th><th>Payment</th><th>Actions</th></tr></thead><tbody>{filtered.map(p=><tr key={p.id}><td>{p.id}</td><td style={{fontWeight:600}}>{p.supplierName}</td><td>{p.date}</td><td>{formatINR(p.totalAmount)}</td><td>{formatINR(p.paidAmount||0)}</td><td>{formatINR(p.balanceDue??p.totalAmount)}</td><td><span className="badge status-blue">{p.deliveryStatus}</span></td><td><span className={`badge ${p.paymentStatus==='Paid'?'status-green':p.paymentStatus==='Partial'?'status-orange':'status-gray'}`}>{p.paymentStatus}</span></td><td><div style={{display:'flex',gap:6}}><button className="btn-icon-only" title="View details" onClick={()=>setSelected(p)}><Eye size={16}/></button>{p.deliveryStatus!=='Received'&&<button className="btn-icon-only" disabled={actionPending} title="Receive stock" onClick={()=>receive(p)}><PackageCheck size={16}/></button>}{(p.balanceDue??p.totalAmount)>0&&<button className="btn-icon-only" title="Record payment" onClick={()=>openPayment(p)}><CreditCard size={16}/></button>}</div></td></tr>)}</tbody></table></div>

    {isAddBillOpen&&<Modal title="Create Purchase Bill" close={()=>setIsAddBillOpen(false)}><form onSubmit={createBill}>{formError&&<div style={errorStyle}>{formError}</div>}<Field label="Supplier"><select className="select-dropdown" value={supplierName} onChange={e=>setSupplierName(e.target.value)} style={full}><option value="">Select supplier</option>{suppliers.map(s=><option key={s.id}>{s.vendorName}</option>)}</select></Field><Field label="Delivery status"><select className="select-dropdown" value={deliveryStatus} onChange={e=>setDeliveryStatus(e.target.value as PurchaseBill['deliveryStatus'])} style={full}><option>Received</option><option>In Transit</option><option>Pending</option></select></Field><Field label="Explicit line item"><div style={{display:'grid',gridTemplateColumns:'2fr 1fr auto',gap:8}}><select className="select-dropdown" value={lineSku} onChange={e=>setLineSku(e.target.value)}><option value="">Select SKU</option>{purchaseableItems.map(i=><option key={i.sku} value={i.sku}>{i.sku} — {i.name}</option>)}</select><input type="number" step="any" value={lineQty} onChange={e=>setLineQty(e.target.value)} placeholder="Qty"/><button type="button" className="btn-action-secondary" onClick={addLineItem}>Add</button></div></Field>{lineItems.map((li,i)=><div key={`${li.sku}-${i}`} style={{fontSize:13,marginBottom:6}}>{li.sku} — {li.quantity} {li.unit} × {formatINR(li.unitCost||0)} <button type="button" onClick={()=>setLineItems(x=>x.filter((_,j)=>j!==i))}>remove</button></div>)}<p><strong>Total: {formatINR(computedTotal)}</strong></p><Footer><button type="button" className="btn-action-secondary" onClick={()=>setIsAddBillOpen(false)}>Cancel</button><button className="btn-action-primary">Create Purchase</button></Footer></form></Modal>}

    {currentSelected&&!paymentOpen&&<Modal title={`Purchase ${currentSelected.id}`} close={()=>setSelected(null)}><p><strong>{currentSelected.supplierName}</strong></p><p>Total {formatINR(currentSelected.totalAmount)} · Paid {formatINR(currentSelected.paidAmount||0)} · Balance {formatINR(currentSelected.balanceDue??currentSelected.totalAmount)}</p><h4>Line Items</h4>{currentSelected.lineItems.map((li,i)=><p key={i}>{li.sku} — {li.itemName}: {li.quantity} {li.unit}</p>)}<h4>Payment History</h4>{history.length?history.map(p=><p key={p.id}>{p.paymentDate} · {formatINR(p.amount)} · {p.paymentMethod}{p.referenceNumber?` · ${p.referenceNumber}`:''}</p>):<p>No supplier payments yet. Record a payment when funds are sent.</p>}<Footer>{currentSelected.deliveryStatus!=='Received'&&<button className="btn-action-secondary" onClick={()=>receive(currentSelected)}>Receive Stock</button>}{(currentSelected.balanceDue??0)>0&&<button className="btn-action-primary" onClick={()=>openPayment(currentSelected)}>Record Payment</button>}</Footer></Modal>}

    {paymentOpen&&currentSelected&&<Modal title={`Record Supplier Payment — ${currentSelected.id}`} close={()=>{setPaymentOpen(false);setSelected(null)}}><form onSubmit={submitPayment}>{formError&&<div style={errorStyle}>{formError}</div>}<p>Balance due: <strong>{formatINR(currentSelected.balanceDue??currentSelected.totalAmount)}</strong></p><Field label="Amount"><input type="number" step="0.01" value={paymentAmount} onChange={e=>setPaymentAmount(e.target.value)} required style={full}/></Field><Field label="Payment Date"><input type="date" value={paymentDate} onChange={e=>setPaymentDate(e.target.value)} required style={full}/></Field><Field label="Payment Method"><select value={paymentMethod} onChange={e=>setPaymentMethod(e.target.value)} style={full}>{activeMasterOptions('paymentMethod').map(x=><option key={x.id} value={x.name}>{x.name}</option>)}</select></Field><Field label="Reference Number"><input value={referenceNumber} onChange={e=>setReferenceNumber(e.target.value)} style={full}/></Field><Field label="Notes"><input value={paymentNotes} onChange={e=>setPaymentNotes(e.target.value)} style={full}/></Field><Footer><button type="button" className="btn-action-secondary" onClick={()=>setPaymentOpen(false)}>Cancel</button><button disabled={actionPending} className="btn-action-primary">{actionPending?'Recording...':'Record Payment'}</button></Footer></form></Modal>}
  </div>;
};

const K=({title,value}:{title:string,value:string})=><div className="kpi-card"><span className="kpi-title">{title}</span><span className="kpi-value" style={{fontSize:'1.25rem'}}>{value}</span></div>;
const Field=({label,children}:{label:string,children:React.ReactNode})=><div style={{display:'flex',flexDirection:'column',gap:6,marginBottom:14}}><label style={{fontSize:12,fontWeight:700}}>{label}</label>{children}</div>;
const Footer=({children}:{children:React.ReactNode})=><div style={{display:'flex',justifyContent:'flex-end',gap:8,marginTop:18}}>{children}</div>;
const Modal=({title,close,children}:{title:string,close:()=>void,children:React.ReactNode})=><div style={{position:'fixed',inset:0,background:'rgba(0,0,0,.55)',display:'flex',alignItems:'center',justifyContent:'center',zIndex:1000}}><div style={{background:'var(--glass-bg)',border:'1px solid var(--glass-border)',borderRadius:'var(--radius-xl)',width:620,maxHeight:'85vh',overflow:'auto',padding:22}}><div style={{display:'flex',justifyContent:'space-between',marginBottom:18}}><h3 style={{margin:0}}>{title}</h3><button onClick={close} style={{border:0,background:'none',fontSize:24,cursor:'pointer'}}>&times;</button></div>{children}</div></div>;
const full:React.CSSProperties={width:'100%',height:40};
const errorStyle:React.CSSProperties={background:'rgba(234,67,53,.12)',border:'1px solid rgba(234,67,53,.35)',color:'#ea4335',padding:'10px 12px',borderRadius:8,fontSize:13,fontWeight:600,marginBottom:12};
