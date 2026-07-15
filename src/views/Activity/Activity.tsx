import React, { useMemo, useState } from 'react';
import { Search, History } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useRecordNavigation, type RecordModule } from '../../context/RecordNavigation';
import './Activity.css';
export const Activity: React.FC = () => {
 const {auditEvents}=useApp(); const {navigateToRecord}=useRecordNavigation(); const [q,setQ]=useState(''); const [module,setModule]=useState('all'); const [actor,setActor]=useState('all');
 const actors=[...new Set(auditEvents.map(e=>e.actor))];
 const rows=useMemo(()=>auditEvents.filter(e=>(module==='all'||e.module===module)&&(actor==='all'||e.actor===actor)&&(!q||`${e.action} ${e.summary} ${e.recordId}`.toLowerCase().includes(q.toLowerCase()))),[auditEvents,module,actor,q]);
 return <div className="activity-history-view"><div className="view-header"><div><h2 className="view-title">Activity History</h2><p className="view-subtitle">Append-only system activity recorded from Phase 12 onward.</p></div></div>
 <div className="audit-filters"><div className="search-bar"><Search size={16}/><input value={q} onChange={e=>setQ(e.target.value)} placeholder="Search action, record or summary..."/></div><select value={module} onChange={e=>setModule(e.target.value)}><option value="all">All Modules</option>{[...new Set(auditEvents.map(e=>e.module))].map(x=><option key={x}>{x}</option>)}</select><select value={actor} onChange={e=>setActor(e.target.value)}><option value="all">All Active Users</option>{actors.map(x=><option key={x}>{x}</option>)}</select></div>
 <div className="audit-table"><div className="audit-head"><span>TIME</span><span>ACTIVE USER</span><span>ACTION</span><span>MODULE</span><span>RECORD</span><span>SUMMARY</span></div>{rows.length?rows.map(e=><div className="audit-row" key={e.id}><span>{new Date(e.timestamp).toLocaleString()}</span><b>{e.actor}</b><span>{e.action.replaceAll('_',' ')}</span><span>{e.module}</span><button onClick={()=>navigateToRecord(e.module as RecordModule,e.recordId)}>{e.recordId}</button><span>{e.summary}</span></div>):<div className="audit-empty"><History size={28}/><b>No activity recorded yet</b><span>New successful actions will appear here. Existing Phase 1–11 data is not backfilled.</span></div>}</div></div>
}
