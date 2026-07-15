import React, { useMemo, useState, useEffect } from 'react';
import { Search, Activity, Terminal, LogOut, ShieldCheck } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useRecordNavigation, type RecordModule } from '../../context/RecordNavigation';
import { useAuth } from '../../context/AuthContext';
import './Header.css';
interface HeaderProps { activeTabLabel: string; }
type SearchResult={group:string;module:RecordModule;id:string;title:string;meta:string};
export const Header:React.FC<HeaderProps>=({activeTabLabel})=>{
 const [time,setTime]=useState(new Date()); const [query,setQuery]=useState(''); const {navigateToRecord}=useRecordNavigation(); const auth=useAuth();
 const {inventory,grindingJobs,productionJobs,blendingBatches,sales,purchases,expenses,customers,suppliers,payments,purchasePayments,expensePayments}=useApp();
 useEffect(()=>{const t=setInterval(()=>setTime(new Date()),1000);return()=>clearInterval(t)},[]);
 const results=useMemo(()=>{const q=query.trim().toLowerCase();if(q.length<2)return[] as SearchResult[];const hit=(...v:(string|undefined)[])=>v.some(x=>x?.toLowerCase().includes(q));const r:SearchResult[]=[];
 inventory.forEach(x=>hit(x.sku,x.name,x.customerName)&&r.push({group:'Inventory',module:'inventory',id:x.sku,title:`${x.sku} — ${x.name}`,meta:`${x.stock} ${x.unit}`}));
 sales.forEach(x=>hit(x.id,x.customerName,x.grindingJobId)&&r.push({group:'Sales',module:'sales',id:x.id,title:x.id,meta:x.customerName}));
 purchases.forEach(x=>hit(x.id,x.supplierName)&&r.push({group:'Purchases',module:'purchase',id:x.id,title:x.id,meta:x.supplierName}));
 grindingJobs.forEach(x=>hit(x.id,x.customerName,x.materialName,x.operator,x.chargeInvoiceId)&&r.push({group:'Operations',module:'grinding',id:x.id,title:x.id,meta:`Grinding · ${x.materialName}`}));
 productionJobs.forEach(x=>hit(x.id,x.productName,x.productSku,x.bomId)&&r.push({group:'Operations',module:'production',id:x.id,title:x.id,meta:`Production · ${x.productName}`}));
 blendingBatches.forEach(x=>hit(x.id,x.outputName,x.outputSku)&&r.push({group:'Operations',module:'blending',id:x.id,title:x.id,meta:`Blending · ${x.outputName}`}));
 expenses.forEach(x=>hit(x.id,x.description,x.category)&&r.push({group:'Finance',module:'expenses',id:x.id,title:x.id,meta:x.description}));
 customers.forEach(x=>hit(x.id,x.companyName,x.contactPerson,x.email)&&r.push({group:'Parties',module:'customers',id:x.id,title:x.companyName,meta:x.id}));
 suppliers.forEach(x=>hit(x.id,x.vendorName,x.segment,x.representative)&&r.push({group:'Parties',module:'suppliers',id:x.id,title:x.vendorName,meta:x.id}));
 payments.forEach(x=>hit(x.id,x.referenceNumber)&&r.push({group:'Payments',module:'sales',id:x.invoiceId,title:x.id,meta:`Customer payment · ${x.invoiceId}`}));
 purchasePayments.forEach(x=>hit(x.id,x.referenceNumber)&&r.push({group:'Payments',module:'purchase',id:x.purchaseId,title:x.id,meta:`Supplier payment · ${x.purchaseId}`}));
 expensePayments.forEach(x=>hit(x.id,x.referenceNumber)&&r.push({group:'Payments',module:'expenses',id:x.expenseId,title:x.id,meta:`Expense payment · ${x.expenseId}`}));
 return r.slice(0,12)},[query,inventory,grindingJobs,productionJobs,blendingBatches,sales,purchases,expenses,customers,suppliers,payments,purchasePayments,expensePayments]);
 const select=(r:SearchResult)=>{navigateToRecord(r.module,r.id);setQuery('')};
 return <header className="os-header"><div className="header-left"><div className="system-logo"><Terminal className="logo-icon" size={18}/><span className="logo-text">DEVNOOR <span className="highlight">OS</span></span></div><div className="divider"/><div className="active-app-badge"><span className="badge-dot"/><span className="badge-text">{activeTabLabel}</span></div></div>
 <div className="header-center"><div className="search-bar global-search"><Search className="search-icon" size={16}/><input value={query} onChange={e=>setQuery(e.target.value)} type="text" placeholder="Search SKU, invoice, job, customer, payment..." className="search-input" aria-label="Global search"/><span className="search-shortcut">GLOBAL</span>{query.trim().length>=2&&<div className="global-search-results">{results.length?results.map((r,i)=><button key={`${r.group}-${r.id}-${i}`} onClick={()=>select(r)}><span><b>{r.title}</b><small>{r.group}</small></span><em>{r.meta}</em></button>):<div className="global-search-empty">No matching records</div>}</div>}</div></div>
 <div className="header-right"><div className="authenticated-user"><ShieldCheck size={15}/><span><small>AUTHENTICATED USER</small><b>{auth.fullName.toUpperCase()}</b></span><em>{auth.role.replaceAll('_',' ')}</em></div>{auth.isCloud&&<button className="signout-btn" onClick={()=>void auth.signOut()} title="Sign out"><LogOut size={16}/></button>}<div className="system-status"><Activity className="status-icon pulse-green" size={14}/><span className="status-label">SYS_OK</span></div><div className="time-widget"><span className="time-display">{time.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit',second:'2-digit'})}</span><span className="date-display">{time.toLocaleDateString([],{weekday:'short',month:'short',day:'numeric'})}</span></div><div className="divider"/></div></header>
}
