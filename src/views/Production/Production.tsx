import { createRecordId } from '../../utils/ids';
import React, { useEffect, useMemo, useState } from 'react';
import { Eye, Pause, Play, Plus, RotateCcw, Search, SquareCheckBig, XCircle } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useUX } from '../../components/UX/UXProvider';
import type { ProductionConsumption, ProductionJob } from '../../types';
import { useRecordNavigation } from '../../context/RecordNavigation';

const overlay: React.CSSProperties = { position: 'fixed', inset: 0, background: 'rgba(0,0,0,.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 };
const modal: React.CSSProperties = { width: 'min(760px,92vw)', maxHeight: '90vh', overflowY: 'auto', background: 'var(--bg-level-0)', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-lg)', padding: 24 };
const input: React.CSSProperties = { width: '100%', height: 40, padding: '0 10px', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-md)', background: 'var(--bg-level-0)', color: 'var(--text-primary)' };

export const Production: React.FC = () => {
  const { notify, confirmAction } = useUX();
  const { focus } = useRecordNavigation();
  const { productionJobs, bomDefinitions, addProductionJob, startProductionJob, pauseProductionJob, resumeProductionJob, completeProductionJob, reconcileProductionJob, closeProductionJob, cancelProductionJob, activeMasterOptions } = useApp();
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [selectedJob, setSelectedJob] = useState<ProductionJob | null>(null);
  const [bomId, setBomId] = useState(bomDefinitions[0]?.id || '');
  const [plannedQuantity, setPlannedQuantity] = useState('1000');
  const [line, setLine] = useState('Packing Line 1');
  const [operator, setOperator] = useState('Amit Patel');
  const [goodOutput, setGoodOutput] = useState('');
  const [rejectedOutput, setRejectedOutput] = useState('0');
  const [consumptions, setConsumptions] = useState<ProductionConsumption[]>([]);
  const [error, setError] = useState('');
  const [actionPending, setActionPending] = useState(false);

  useEffect(() => {
    if (selectedJob) setSelectedJob(productionJobs.find((j) => j.id === selectedJob.id) || null);
  }, [productionJobs, selectedJob?.id]);

  useEffect(() => { if (focus?.module === 'production') { const job=productionJobs.find(j=>j.id===focus.recordId); if(job){setSearchTerm(job.id);setSelectedJob(job);} } }, [focus?.nonce, productionJobs]);

  const filtered = useMemo(() => productionJobs.filter((j) => (j.id.toLowerCase().includes(searchTerm.toLowerCase()) || j.productName.toLowerCase().includes(searchTerm.toLowerCase())) && (statusFilter === 'All' || j.status === statusFilter)), [productionJobs, searchTerm, statusFilter]);
  const selectedBom = bomDefinitions.find((b) => b.id === bomId);

  const openComplete = (job: ProductionJob) => {
    const bom = bomDefinitions.find((b) => b.id === job.bomId);
    const factor = job.plannedQuantity / (bom?.standardBatchQty || 1);
    setGoodOutput(String(job.plannedQuantity)); setRejectedOutput('0');
    setConsumptions((bom?.components || []).map((c) => ({ sku: c.sku, unit: c.unit, quantity: Number((c.quantityPerBatch * factor).toFixed(3)) })));
    setSelectedJob(job); setError('');
  };
  const run = (fn: () => { success: boolean; error?: string }) => {
    if (actionPending) return; setActionPending(true); setError('');
    const result = fn(); if (!result.success) setError(result.error || 'Action failed.'); setActionPending(false);
  };
  const create = (e: React.FormEvent) => {
    e.preventDefault(); if (!selectedBom) return setError('Select a valid BOM.');
    const qty = Number(plannedQuantity); const now = new Date().toISOString();
    const job: ProductionJob = { id: createRecordId('JOB-PR'), bomId: selectedBom.id, productSku: selectedBom.productSku, productName: selectedBom.productName, plannedQuantity: qty, actualGoodOutputQty: 0, rejectedOutputQty: 0, line, operator, status: 'PLANNED', actualConsumptions: [], stockPostingApplied: false, createdAt: now };
    const result = addProductionJob(job); if (!result.success) return setError(result.error || 'Could not create order.'); setIsCreateOpen(false); setError('');
  };
  const complete = () => selectedJob && run(() => completeProductionJob(selectedJob.id, { actualGoodOutputQty: Number(goodOutput), rejectedOutputQty: Number(rejectedOutput), actualConsumptions: consumptions }));
  const progress = (s: ProductionJob['status']) => s === 'PLANNED' ? 0 : s === 'IN_PROGRESS' ? 35 : s === 'PAUSED' ? 35 : s === 'COMPLETED' ? 80 : 100;

  return <div className="view-container">
    <div className="view-header-row"><div><h2 className="view-title-text">Spice Production & Packing</h2><p className="view-desc-text">Explicit BOM production orders with actual consumption and reconciliation.</p></div><button className="btn-action-primary" onClick={() => { setError(''); setIsCreateOpen(true); }}><Plus size={16}/> Create Production Order</button></div>
    <div className="kpi-grid">
      <div className="kpi-card"><span className="kpi-title">Active Jobs</span><span className="kpi-value">{productionJobs.filter((j) => j.status === 'IN_PROGRESS' || j.status === 'PAUSED').length}</span></div>
      <div className="kpi-card"><span className="kpi-title">Awaiting Reconciliation</span><span className="kpi-value">{productionJobs.filter((j) => j.status === 'COMPLETED').length}</span></div>
      <div className="kpi-card"><span className="kpi-title">Reconciled / Closed</span><span className="kpi-value">{productionJobs.filter((j) => j.status === 'RECONCILED' || j.status === 'CLOSED').length}</span></div>
    </div>
    <div className="filter-strip"><div className="filter-left"><div className="search-field"><Search size={16}/><input placeholder="Search Order ID or Product..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)}/></div><select className="select-dropdown" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}><option>All</option>{['PLANNED','IN_PROGRESS','PAUSED','COMPLETED','RECONCILED','CLOSED','CANCELLED'].map((s) => <option key={s}>{s}</option>)}</select></div></div>
    {error && <div style={{ marginBottom: 12, color: '#ea4335', fontWeight: 600 }}>{error}</div>}
    <div className="data-grid-panel"><table className="base-table"><thead><tr><th>Order ID</th><th>Product / BOM</th><th>Plan</th><th>Actual Good</th><th>Progress</th><th>Operator</th><th>Status</th><th>Actions</th></tr></thead><tbody>{filtered.map((job) => <tr key={job.id}><td style={{fontFamily:'var(--font-mono)',fontWeight:600}}>{job.id}</td><td><b>{job.productName}</b><div style={{fontSize:11,color:'var(--text-secondary)'}}>{job.bomId}</div></td><td>{job.plannedQuantity.toLocaleString()} packets</td><td>{job.actualGoodOutputQty.toLocaleString()} packets</td><td>{progress(job.status)}%</td><td>{job.operator}</td><td><span className="badge status-blue">{job.status.replace('_',' ')}</span></td><td><div style={{display:'flex',gap:6}}><button className="btn-action-secondary" title="View" onClick={() => { setSelectedJob(job); setError(''); }}><Eye size={15}/></button>{job.status==='PLANNED' && <><button className="btn-action-secondary" title="Start" disabled={actionPending} onClick={() => run(() => startProductionJob(job.id))}><Play size={15}/></button><button className="btn-action-secondary" title="Cancel" disabled={actionPending} onClick={async () => { if(await confirmAction({title:'Cancel production order?',message:`${job.id} will be cancelled. No inventory will be posted.`,confirmLabel:'Cancel Order',danger:true})) { run(() => cancelProductionJob(job.id)); notify('Production order cancelled.'); } }}><XCircle size={15}/></button></>}{job.status==='IN_PROGRESS' && <><button className="btn-action-secondary" title="Pause" disabled={actionPending} onClick={() => run(() => pauseProductionJob(job.id))}><Pause size={15}/></button><button className="btn-action-primary" onClick={() => openComplete(job)}>Complete</button></>}{job.status==='PAUSED' && <button className="btn-action-secondary" title="Resume" onClick={() => run(() => resumeProductionJob(job.id))}><RotateCcw size={15}/></button>}{job.status==='COMPLETED' && <button className="btn-action-primary" disabled={actionPending} onClick={async () => { if(await confirmAction({title:'Reconcile production?',message:'Actual material consumption will be deducted and good finished output will be added to inventory.',confirmLabel:'Reconcile Production'})) { const r=reconcileProductionJob(job.id); if(r.success) notify('Production reconciled and inventory posted.'); else notify(r.error||'Reconciliation failed.','error'); } }}>Reconcile</button>}{job.status==='RECONCILED' && <button className="btn-action-secondary" disabled={actionPending} onClick={() => run(() => closeProductionJob(job.id))}><SquareCheckBig size={15}/> Close</button>}</div></td></tr>)}{!filtered.length && <tr><td colSpan={8} style={{textAlign:'center',padding:30}}><strong>No production orders found.</strong>Create a production order to plan packing work.</td></tr>}</tbody></table></div>

    {isCreateOpen && <div style={overlay}><div style={modal}><h3>Create Production Order</h3><form onSubmit={create}><label>BOM / Finished Product</label><select style={input} value={bomId} onChange={(e) => setBomId(e.target.value)}>{bomDefinitions.map((b) => <option key={b.id} value={b.id}>{b.productName} — {b.id}</option>)}</select>{selectedBom && <div style={{margin:'12px 0',padding:12,background:'var(--bg-level-1)',borderRadius:8}}><b>Standard BOM for {selectedBom.standardBatchQty} {selectedBom.outputUnit}</b>{selectedBom.components.map((c) => <div key={c.sku}>{c.sku}: {c.quantityPerBatch} {c.unit} — {c.itemName}</div>)}</div>}<div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12}}><div><label>Planned Quantity</label><input type="number" min="1" style={input} value={plannedQuantity} onChange={(e)=>setPlannedQuantity(e.target.value)}/></div><div><label>Operator</label><input style={input} value={operator} onChange={(e)=>setOperator(e.target.value)}/></div><div><label>Production Line</label><select style={input} value={line} onChange={(e)=>setLine(e.target.value)}>{activeMasterOptions('productionLine').map(x=><option key={x.id} value={x.name}>{x.name}</option>)}</select></div></div>{error && <p style={{color:'#ea4335'}}>{error}</p>}<div style={{display:'flex',justifyContent:'flex-end',gap:8,marginTop:20}}><button type="button" className="btn-action-secondary" onClick={()=>setIsCreateOpen(false)}>Cancel</button><button className="btn-action-primary">Create PLANNED Order</button></div></form></div></div>}

    {selectedJob && <div style={overlay}><div style={modal}><div style={{display:'flex',justifyContent:'space-between'}}><h3>{selectedJob.id} — {selectedJob.status}</h3><button className="btn-action-secondary" onClick={()=>setSelectedJob(null)}>×</button></div><p><b>{selectedJob.productName}</b> · {selectedJob.bomId}</p><p>Plan: {selectedJob.plannedQuantity} packets · Good output: {selectedJob.actualGoodOutputQty} · Rejected: {selectedJob.rejectedOutputQty}</p><p>Stock posted: <b>{selectedJob.stockPostingApplied ? 'YES' : 'NO'}</b></p>{selectedJob.status==='IN_PROGRESS' && <><h4>Complete Production — Actual Physical Results</h4><div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12}}><div><label>Good packets produced</label><input type="number" style={input} value={goodOutput} onChange={(e)=>setGoodOutput(e.target.value)}/></div><div><label>Rejected packets</label><input type="number" style={input} value={rejectedOutput} onChange={(e)=>setRejectedOutput(e.target.value)}/></div></div><h4>Actual Material Consumption</h4>{consumptions.map((c,i)=><div key={c.sku} style={{display:'grid',gridTemplateColumns:'1fr 160px',gap:10,marginBottom:8}}><div>{c.sku} ({c.unit})</div><input type="number" step="0.001" style={input} value={c.quantity} onChange={(e)=>setConsumptions((prev)=>prev.map((x,idx)=>idx===i?{...x,quantity:Number(e.target.value)}:x))}/></div>)}<button className="btn-action-primary" disabled={actionPending} onClick={complete}>Save Completion</button></>}{selectedJob.actualConsumptions.length>0 && <><h4>Recorded Consumption</h4>{selectedJob.actualConsumptions.map((c)=><div key={c.sku}>{c.sku}: {c.quantity} {c.unit}</div>)}</>}{error && <p style={{color:'#ea4335'}}>{error}</p>}</div></div>}
  </div>;
};
