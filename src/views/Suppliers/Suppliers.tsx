import { createRecordId } from '../../utils/ids';
import React, { useEffect, useState } from 'react';
import { Search, Plus, Mail } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatINR } from '../../utils/currency';
import type { Supplier } from '../../types';
import { useRecordNavigation } from '../../context/RecordNavigation';
import { useUX } from '../../components/UX/UXProvider';

export const Suppliers: React.FC = () => {
  const { focus } = useRecordNavigation();
  const { suppliers, purchases, addSupplier } = useApp();
  const { notify } = useUX();
  const [searchTerm,setSearchTerm]=useState(''); const [open,setOpen]=useState(false);
  const [name,setName]=useState(''); const [segment,setSegment]=useState('Whole Spices'); const [rep,setRep]=useState(''); const [email,setEmail]=useState(''); const [leadTime,setLeadTime]=useState('5'); const [status,setStatus]=useState<Supplier['status']>('Active');
  const metrics=(n:string)=>{const b=purchases.filter(p=>p.supplierName===n);return{purchased:b.reduce((a,p)=>a+p.totalAmount,0),paid:b.reduce((a,p)=>a+(p.paidAmount||0),0),outstanding:b.reduce((a,p)=>a+(p.balanceDue??p.totalAmount),0)}};
  const totalPayables=purchases.reduce((a,p)=>a+(p.balanceDue??p.totalAmount),0); const avgLead=suppliers.reduce((a,s)=>a+s.leadTime,0)/(suppliers.length||1);
  useEffect(()=>{if(focus?.module==='suppliers')setSearchTerm(focus.recordId)},[focus?.nonce]);
  const filtered=suppliers.filter(s=>s.vendorName.toLowerCase().includes(searchTerm.toLowerCase())||s.segment.toLowerCase().includes(searchTerm.toLowerCase())||s.id.toLowerCase().includes(searchTerm.toLowerCase()));
  const submit=(e:React.FormEvent)=>{e.preventDefault();if(!name||!rep)return;const lead=Number(leadTime);if(!Number.isFinite(lead)||lead<0){notify('Lead time must be a valid non-negative number.','error');return}const result=addSupplier({id:createRecordId('VEN'),vendorName:name,segment,representative:rep,email:email||`${rep.toLowerCase().replace(' ','.')}@vendor.local`,accountsPayable:0,leadTime:lead,status});if(!result.success){notify(result.error||'Supplier could not be created.','error');return}setOpen(false);setName('');setRep('');setEmail('');};
  return <div className="view-container">
    <div className="view-header-row"><div><h2 className="view-title-text">Supplier Directory</h2><p className="view-desc-text">Supplier performance and payables derived from actual purchase bills.</p></div><button className="btn-action-primary" onClick={()=>setOpen(true)}><Plus size={16}/> Add Supplier</button></div>
    <div className="kpi-grid"><K t="Total Active Suppliers" v={`${suppliers.length} Vendors`}/><K t="Total Accounts Payable" v={formatINR(totalPayables)}/><K t="Average Lead Time" v={`${avgLead.toFixed(1)} Days`}/></div>
    <div className="filter-strip"><div className="filter-left"><div className="search-field"><Search size={16}/><input placeholder="Search vendor name or segment..." value={searchTerm} onChange={e=>setSearchTerm(e.target.value)}/></div></div></div>
    <div className="data-grid-panel"><table className="base-table"><thead><tr><th>Vendor ID</th><th>Supplier</th><th>Segment</th><th>Representative</th><th>Email</th><th>Total Purchased</th><th>Total Paid</th><th>Outstanding Payable</th><th>Lead Time</th><th>Status</th></tr></thead><tbody>{filtered.map(s=>{const m=metrics(s.vendorName);return <tr key={s.id}><td>{s.id}</td><td style={{fontWeight:600}}>{s.vendorName}</td><td>{s.segment}</td><td>{s.representative}</td><td><a href={`mailto:${s.email}`}><Mail size={12}/> {s.email}</a></td><td>{formatINR(m.purchased)}</td><td>{formatINR(m.paid)}</td><td style={{fontWeight:600,color:m.outstanding>0?'#ff9900':'var(--text-secondary)'}}>{formatINR(m.outstanding)}</td><td>{s.leadTime} Days</td><td><span className="badge status-blue">{s.status}</span></td></tr>})}</tbody></table></div>
    {open&&<div style={overlay}><div style={modal}><div style={{display:'flex',justifyContent:'space-between'}}><h3>Add Material Supplier</h3><button onClick={()=>setOpen(false)}>&times;</button></div><form onSubmit={submit}><F l="Supplier / Vendor Name"><input value={name} onChange={e=>setName(e.target.value)} required/></F><F l="Material Segment"><select value={segment} onChange={e=>setSegment(e.target.value)}><option>Whole Spices</option><option>Packaging Material</option><option>Processing Oils</option><option>Logistics</option></select></F><F l="Representative"><input value={rep} onChange={e=>setRep(e.target.value)} required/></F><F l="Email"><input type="email" value={email} onChange={e=>setEmail(e.target.value)}/></F><F l="Lead Time (Days)"><input type="number" value={leadTime} onChange={e=>setLeadTime(e.target.value)}/></F><F l="Status"><select value={status} onChange={e=>setStatus(e.target.value as Supplier['status'])}><option>Active</option><option>Preferred</option><option>Under Review</option></select></F><div style={{display:'flex',justifyContent:'flex-end',gap:8}}><button type="button" className="btn-action-secondary" onClick={()=>setOpen(false)}>Cancel</button><button className="btn-action-primary">Register Vendor</button></div></form></div></div>}
  </div>;
};
const K=({t,v}:{t:string,v:string})=><div className="kpi-card"><span className="kpi-title">{t}</span><span className="kpi-value" style={{fontSize:'1.25rem'}}>{v}</span></div>;
const F=({l,children}:{l:string,children:React.ReactNode})=><div style={{display:'flex',flexDirection:'column',gap:6,marginBottom:12}}><label style={{fontSize:12,fontWeight:700}}>{l}</label>{children}</div>;
const overlay:React.CSSProperties={position:'fixed',inset:0,background:'rgba(0,0,0,.55)',display:'flex',alignItems:'center',justifyContent:'center',zIndex:1000};
const modal:React.CSSProperties={background:'var(--glass-bg)',border:'1px solid var(--glass-border)',borderRadius:'var(--radius-xl)',width:500,padding:22};
