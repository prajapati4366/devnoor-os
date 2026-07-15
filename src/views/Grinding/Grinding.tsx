import { createRecordId } from '../../utils/ids';
import React, { useState, useEffect } from 'react';
import { Search, Plus, Play, Eye, Thermometer, IndianRupee, CheckCircle, XCircle, Lock } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useUX } from '../../components/UX/UXProvider';
import type { GrindingJob, GrindingJobStatus } from '../../types';
import { formatINR } from '../../utils/currency';
import { useRecordNavigation } from '../../context/RecordNavigation';

export const Grinding: React.FC = () => {
  const { notify, confirmAction } = useUX();
  const { focus, navigateToRecord } = useRecordNavigation();
  const {
    grindingJobs,
    addGrindingJob,
    startGrindingJob,
    completeGrindingJob,
    reconcileGrindingJob,
    closeGrindingJob,
    cancelGrindingJob,
    customers,
  } = useApp();

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');

  const [isAddJobOpen, setIsAddJobOpen] = useState(false);
  const [selectedJob, setSelectedJob] = useState<GrindingJob | null>(null);
  const [actionError, setActionError] = useState('');
  const [actionPending, setActionPending] = useState(false);

  // Create form (PLANNED only)
  const [materialName, setMaterialName] = useState('Guntur Red Chilli');
  const [customerName, setCustomerName] = useState('');
  const [jobDate, setJobDate] = useState(new Date().toISOString().split('T')[0]);
  const [grindingChargePerKg, setGrindingChargePerKg] = useState('12');
  const [customerRaw, setCustomerRaw] = useState('100');
  const [devnoorRaw, setDevnoorRaw] = useState('10');
  const [oilAddition, setOilAddition] = useState('5');
  const [sieveMesh, setSieveMesh] = useState('60 Mesh');
  const [millTemp, setMillTemp] = useState('45');
  const [operator, setOperator] = useState('Ram Singh');
  const [formError, setFormError] = useState('');

  // Complete transition form
  const [completeFinalOutput, setCompleteFinalOutput] = useState('');
  const [completeTemp, setCompleteTemp] = useState('');
  const [completeSieve, setCompleteSieve] = useState('60 Mesh');

  // Reconcile transition form
  const [reconcileTake, setReconcileTake] = useState('');
  const [reconcileIncludeOil, setReconcileIncludeOil] = useState(false);
  const [reconcileChargePerKg, setReconcileChargePerKg] = useState('12');
  const [isTakeOverridden, setIsTakeOverridden] = useState(false);

  useEffect(() => { if (focus?.module === 'grinding') { const job = grindingJobs.find(j => j.id === focus.recordId); if (job) { setSearchTerm(job.id); setSelectedJob(job); } } }, [focus?.nonce, grindingJobs]);

  const customerRawKg = parseFloat(customerRaw) || 0;
  const devnoorRawKg = parseFloat(devnoorRaw) || 0;
  const oilAdditionKg = parseFloat(oilAddition) || 0;
  const chargePerKg = parseFloat(grindingChargePerKg) || 0;
  const totalRawInputKg = customerRawKg + devnoorRawKg;
  const totalPhysicalInputKg = customerRawKg + devnoorRawKg + oilAdditionKg;
  const grindingFeeTotal = customerName ? customerRawKg * chargePerKg : 0;

  const computeSuggestedTake = (job: GrindingJob, finalOutput: number) => {
    const totalRaw = job.customerRawMaterialKg + job.devnoorRawMaterialAddedKg;
    const totalPhysical = job.totalPhysicalProcessInputKg;
    if (totalRaw <= 0 || finalOutput <= 0) return 0;
    if (job.includeOilInContribution) {
      const ratio = (job.devnoorRawMaterialAddedKg + job.oilOrProcessAdditionKg) / totalPhysical;
      return finalOutput * ratio;
    }
    return finalOutput * (job.devnoorRawMaterialAddedKg / totalRaw);
  };

  useEffect(() => {
    if (!selectedJob) return;
    const updated = grindingJobs.find((j) => j.id === selectedJob.id);
    if (!updated) {
      setSelectedJob(null);
      return;
    }
    if (
      updated.status !== selectedJob.status ||
      updated.finalPowderOutputKg !== selectedJob.finalPowderOutputKg ||
      updated.devnoorFinalPowderTakeKg !== selectedJob.devnoorFinalPowderTakeKg ||
      updated.customerFinalPowderOutputKg !== selectedJob.customerFinalPowderOutputKg ||
      updated.chargeInvoiceId !== selectedJob.chargeInvoiceId ||
      updated.grindingFeeTotal !== selectedJob.grindingFeeTotal ||
      updated.chargePaymentStatus !== selectedJob.chargePaymentStatus ||
      updated.devRawStockApplied !== selectedJob.devRawStockApplied ||
      updated.devTakeStockApplied !== selectedJob.devTakeStockApplied ||
      updated.serviceInvoiceCreated !== selectedJob.serviceInvoiceCreated
    ) {
      setSelectedJob(updated);
    }
  }, [grindingJobs, selectedJob]);

  useEffect(() => {
    if (!selectedJob || selectedJob.status !== 'COMPLETED') return;
    const suggested = computeSuggestedTake(selectedJob, selectedJob.finalPowderOutputKg);
    if (!isTakeOverridden) {
      setReconcileTake(suggested.toFixed(2));
    }
    setReconcileIncludeOil(selectedJob.includeOilInContribution ?? false);
    setReconcileChargePerKg(String(selectedJob.grindingChargePerKg || 12));
  }, [selectedJob, isTakeOverridden]);

  const handleLaunchJob = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const jobId = createRecordId('GRD');
    const fee = customerName ? customerRawKg * chargePerKg : 0;

    const newJob: GrindingJob = {
      id: jobId,
      materialName,
      customerName,
      customerRawMaterialKg: customerRawKg,
      devnoorRawMaterialAddedKg: devnoorRawKg,
      totalRawMaterialInputKg: totalRawInputKg,
      oilOrProcessAdditionKg: oilAdditionKg,
      totalPhysicalProcessInputKg: totalPhysicalInputKg,
      finalPowderOutputKg: 0,
      actualProcessDifferenceKg: 0,
      actualProcessDifferencePercent: 0,
      devnoorFinalPowderTakeKg: 0,
      customerFinalPowderOutputKg: 0,
      operator,
      status: 'PLANNED',
      date: jobDate,
      sieveMeshSize: sieveMesh,
      millTemperatureCelsius: parseFloat(millTemp) || 45,
      includeOilInContribution: false,
      grindingChargePerKg: chargePerKg,
      grindingFeeTotal: fee,
      chargePaymentStatus: 'N/A',
    };

    const result = addGrindingJob(newJob);
    if (!result.success) {
      setFormError(result.error || 'Failed to create grinding job.');
      return;
    }

    setIsAddJobOpen(false);
    setCustomerName('');
    setJobDate(new Date().toISOString().split('T')[0]);
    setCustomerRaw('100');
    setDevnoorRaw('10');
    setOilAddition('5');
    setGrindingChargePerKg('12');
    setFormError('');
  };

  const openJobDetails = (job: GrindingJob) => {
    setActionError('');
    setIsTakeOverridden(false);
    setSelectedJob(job);
    setCompleteFinalOutput('');
    setCompleteTemp(String(job.millTemperatureCelsius ?? 45));
    setCompleteSieve(job.sieveMeshSize || '60 Mesh');
    if (job.status === 'COMPLETED') {
      const suggested = computeSuggestedTake(job, job.finalPowderOutputKg);
      setReconcileTake(suggested.toFixed(2));
      setReconcileIncludeOil(job.includeOilInContribution ?? false);
      setReconcileChargePerKg(String(job.grindingChargePerKg || 12));
    }
  };

  const runLifecycleAction = (action: () => { success: boolean; error?: string }) => {
    if (actionPending) return;
    setActionPending(true);
    setActionError('');
    const result = action();
    if (!result.success) {
      const message=result.error || 'Action failed.'; setActionError(message); notify(message,'error');
    }
    setActionPending(false);
  };

  const handleStartJob = () => {
    if (!selectedJob) return;
    runLifecycleAction(() => startGrindingJob(selectedJob.id));
  };

  const handleCompleteJob = () => {
    if (!selectedJob) return;
    const finalKg = parseFloat(completeFinalOutput);
    runLifecycleAction(() => {
      const result = completeGrindingJob(selectedJob.id, {
        finalPowderOutputKg: finalKg,
        millTemperatureCelsius: parseFloat(completeTemp) || undefined,
        sieveMeshSize: completeSieve,
      });
      if (result.success) {
        setIsTakeOverridden(false);
      }
      return result;
    });
  };

  const handleReconcileJob = async () => {
    if (!selectedJob) return;
    const ok=await confirmAction({title:'Reconcile grinding job?',message:'DEVNOOR powder take will be posted to inventory and the grinding service invoice may be created.',confirmLabel:'Reconcile Job'});
    if(!ok)return;
    const takeKg = parseFloat(reconcileTake) || 0;
    runLifecycleAction(() => { const result = reconcileGrindingJob(selectedJob.id, {
        devnoorFinalPowderTakeKg: takeKg,
        includeOilInContribution: reconcileIncludeOil,
        grindingChargePerKg: parseFloat(reconcileChargePerKg) || 0,
      }); if(result.success) notify('Grinding job reconciled.'); return result; });
  };

  const handleCloseJob = () => {
    if (!selectedJob) return;
    runLifecycleAction(() => closeGrindingJob(selectedJob.id));
  };

  const handleCancelJob = async () => {
    if (!selectedJob) return;
    if(!await confirmAction({title:'Cancel grinding job?',message:`${selectedJob.id} will be cancelled. This is only allowed for planned jobs.`,confirmLabel:'Cancel Job',danger:true})) return;
    runLifecycleAction(() => { const result=cancelGrindingJob(selectedJob.id); if(result.success) notify('Grinding job cancelled.'); return result; });
  };

  const hasOutputData = (status: GrindingJobStatus) =>
    status === 'COMPLETED' || status === 'RECONCILED' || status === 'CLOSED';

  const hasAllocationData = (status: GrindingJobStatus) =>
    status === 'RECONCILED' || status === 'CLOSED';

  const getStatusBadge = (status: GrindingJobStatus) => {
    switch (status) {
      case 'PLANNED':
        return (
          <span className="badge status-gray">
            <span className="badge-dot-indicator"></span>
            Planned
          </span>
        );
      case 'IN_PROGRESS':
        return (
          <span className="badge status-green">
            <span className="badge-dot-indicator"></span>
            In Progress
          </span>
        );
      case 'COMPLETED':
        return (
          <span className="badge status-orange">
            <span className="badge-dot-indicator"></span>
            Completed
          </span>
        );
      case 'RECONCILED':
        return (
          <span className="badge status-blue">
            <span className="badge-dot-indicator"></span>
            Reconciled
          </span>
        );
      case 'CLOSED':
        return (
          <span className="badge status-green">
            <span className="badge-dot-indicator"></span>
            Closed
          </span>
        );
      case 'CANCELLED':
        return (
          <span className="badge status-red">
            <span className="badge-dot-indicator"></span>
            Cancelled
          </span>
        );
    }
  };

  const getChargeBadge = (status: GrindingJob['chargePaymentStatus']) => {
    switch (status) {
      case 'Paid':
        return (
          <span className="badge status-green" style={{ fontSize: '0.65rem', padding: '1px 5px', display: 'inline-block' }}>
            Paid
          </span>
        );
      case 'Partial':
        return (
          <span className="badge status-orange" style={{ fontSize: '0.65rem', padding: '1px 5px', display: 'inline-block' }}>
            Partial
          </span>
        );
      case 'Unpaid':
        return (
          <span className="badge status-red" style={{ fontSize: '0.65rem', padding: '1px 5px', display: 'inline-block' }}>
            Unpaid
          </span>
        );
      case 'N/A':
      default:
        return (
          <span className="badge status-gray" style={{ fontSize: '0.65rem', padding: '1px 5px', display: 'inline-block' }}>
            N/A
          </span>
        );
    }
  };

  const activeJobsCount = grindingJobs.filter((j) => j.status === 'IN_PROGRESS').length;
  const yieldJobs = grindingJobs.filter((j) => j.status === 'RECONCILED' || j.status === 'CLOSED');
  const avgYieldPct =
    yieldJobs.length > 0
      ? 100 - yieldJobs.reduce((acc, curr) => acc + curr.actualProcessDifferencePercent, 0) / yieldJobs.length
      : 97.2;
  const totalDevnoorTakeL30D = yieldJobs.reduce((acc, curr) => acc + curr.devnoorFinalPowderTakeKg, 0);
  const totalUnbilledCharges = grindingJobs
    .filter((j) => j.chargePaymentStatus === 'Unpaid')
    .reduce((acc, curr) => acc + curr.grindingFeeTotal, 0);

  const filteredJobs = grindingJobs.filter((job) => {
    const matchesSearch =
      job.materialName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      job.id.toLowerCase().includes(searchTerm.toLowerCase()) ||
      job.operator.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (job.customerName && job.customerName.toLowerCase().includes(searchTerm.toLowerCase()));
    const matchesStatus = statusFilter === 'All' || job.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const reconcileSuggestedTake = selectedJob
    ? computeSuggestedTake(
        { ...selectedJob, includeOilInContribution: reconcileIncludeOil },
        selectedJob.finalPowderOutputKg
      )
    : 0;

  useEffect(() => {
    if (!selectedJob || selectedJob.status !== 'COMPLETED' || isTakeOverridden) return;
    setReconcileTake(reconcileSuggestedTake.toFixed(2));
  }, [reconcileIncludeOil, reconcileSuggestedTake, selectedJob, isTakeOverridden]);

  return (
    <div className="view-container">
      <div className="view-header-row">
        <div>
          <h2 className="view-title-text">Spice Grinding Operations</h2>
          <p className="view-desc-text">
            Plan jobs, start grinding, complete output capture, reconcile powder allocation, and close the lifecycle.
          </p>
        </div>
        <div>
          <button className="btn-action-primary" onClick={() => { setFormError(''); setIsAddJobOpen(true); }}>
            <Plus size={16} />
            <span>Plan Grinding Job</span>
          </button>
        </div>
      </div>

      <div className="kpi-grid">
        <div className="kpi-card" style={{ padding: 'var(--space-3) var(--space-4)' }}>
          <span className="kpi-title" style={{ fontSize: '0.7rem' }}>Avg Powder Yield Recovery</span>
          <span className="kpi-value" style={{ fontSize: '1.25rem', color: '#0ebb6c' }}>
            {avgYieldPct.toFixed(1)}% Recovery
          </span>
        </div>
        <div className="kpi-card" style={{ padding: 'var(--space-3) var(--space-4)' }}>
          <span className="kpi-title" style={{ fontSize: '0.7rem' }}>Active Grinding Runs</span>
          <span className="kpi-value" style={{ fontSize: '1.25rem' }}>{activeJobsCount} Machines Run</span>
        </div>
        <div className="kpi-card" style={{ padding: 'var(--space-3) var(--space-4)' }}>
          <span className="kpi-title" style={{ fontSize: '0.7rem' }}>DEVNOOR Take-back Yield (L30D)</span>
          <span className="kpi-value" style={{ fontSize: '1.25rem', color: 'var(--brand-secondary)' }}>
            {totalDevnoorTakeL30D.toFixed(1)} kg
          </span>
        </div>
        <div className="kpi-card" style={{ padding: 'var(--space-3) var(--space-4)' }}>
          <span className="kpi-title" style={{ fontSize: '0.7rem' }}>Unbilled Grinding Charges</span>
          <span className="kpi-value" style={{ fontSize: '1.25rem', color: totalUnbilledCharges > 0 ? '#ff9900' : 'var(--text-primary)' }}>
            {formatINR(totalUnbilledCharges, 0)}
          </span>
        </div>
      </div>

      <div className="filter-strip">
        <div className="filter-left">
          <div className="search-field">
            <Search size={16} style={{ color: 'var(--text-tertiary)' }} />
            <input
              type="text"
              placeholder="Search by Job ID, Spice, or Operator..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
          <select className="select-dropdown" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="All">All Jobs</option>
            <option value="PLANNED">Planned</option>
            <option value="IN_PROGRESS">In Progress</option>
            <option value="COMPLETED">Completed</option>
            <option value="RECONCILED">Reconciled</option>
            <option value="CLOSED">Closed</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
        </div>
      </div>

      <div className="data-grid-panel" style={{ overflowX: 'auto' }}>
        <table className="base-table" style={{ minWidth: '1280px' }}>
          <thead>
            <tr>
              <th>Job ID</th>
              <th>Material</th>
              <th>Customer</th>
              <th>Operator</th>
              <th style={{ backgroundColor: 'rgba(255,255,255,0.01)', textAlign: 'center' }} colSpan={4}>Inputs (Kg)</th>
              <th style={{ backgroundColor: 'rgba(26,115,232,0.02)', textAlign: 'center' }} colSpan={4}>Process Output &amp; Allocation (Kg)</th>
              <th>Tech Stats</th>
              <th>Service Fee</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
            <tr style={{ fontSize: '0.7rem', textTransform: 'uppercase', color: 'var(--text-secondary)' }}>
              <th></th><th></th><th></th><th></th>
              <th style={{ textAlign: 'right', borderBottom: '1px solid var(--border-color)' }}>Cust Raw</th>
              <th style={{ textAlign: 'right', borderBottom: '1px solid var(--border-color)' }}>DEV Raw</th>
              <th style={{ textAlign: 'right', borderBottom: '1px solid var(--border-color)' }}>Process Oil</th>
              <th style={{ textAlign: 'right', borderBottom: '1px solid var(--border-color)', fontWeight: 700 }}>Total Input</th>
              <th style={{ textAlign: 'right', borderBottom: '1px solid var(--border-color)', backgroundColor: 'rgba(26,115,232,0.01)' }}>Final Output</th>
              <th style={{ textAlign: 'center', borderBottom: '1px solid var(--border-color)', backgroundColor: 'rgba(26,115,232,0.01)' }}>Diff (Kg / %)</th>
              <th style={{ textAlign: 'right', borderBottom: '1px solid var(--border-color)', backgroundColor: 'rgba(26,115,232,0.01)', color: 'var(--brand-secondary)' }}>DEV Take</th>
              <th style={{ textAlign: 'right', borderBottom: '1px solid var(--border-color)', backgroundColor: 'rgba(26,115,232,0.01)', color: 'var(--brand-primary)' }}>Cust Yield</th>
              <th></th><th></th><th></th><th></th>
            </tr>
          </thead>
          <tbody>
            {filteredJobs.map((job) => (
              <tr key={job.id}>
                <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>{job.id}</td>
                <td style={{ fontWeight: 600 }}>{job.materialName}</td>
                <td style={{ fontSize: '0.85rem' }}>{job.customerName || <span style={{ color: 'var(--text-tertiary)', fontStyle: 'italic' }}>Internal</span>}</td>
                <td>{job.operator}</td>
                <td style={{ fontFamily: 'var(--font-mono)', textAlign: 'right' }}>{job.customerRawMaterialKg.toFixed(1)}</td>
                <td style={{ fontFamily: 'var(--font-mono)', textAlign: 'right' }}>{job.devnoorRawMaterialAddedKg.toFixed(1)}</td>
                <td style={{ fontFamily: 'var(--font-mono)', textAlign: 'right' }}>{job.oilOrProcessAdditionKg.toFixed(1)}</td>
                <td style={{ fontFamily: 'var(--font-mono)', textAlign: 'right', fontWeight: 600 }}>{job.totalPhysicalProcessInputKg.toFixed(1)}</td>
                <td style={{ fontFamily: 'var(--font-mono)', textAlign: 'right', fontWeight: 600, backgroundColor: 'rgba(26,115,232,0.01)' }}>
                  {hasOutputData(job.status) ? job.finalPowderOutputKg.toFixed(1) : '—'}
                </td>
                <td style={{
                  fontFamily: 'var(--font-mono)', textAlign: 'center', backgroundColor: 'rgba(26,115,232,0.01)',
                  color: !hasOutputData(job.status) ? 'var(--text-primary)' : (job.actualProcessDifferenceKg >= 0 ? '#ea4335' : '#0ebb6c'),
                }}>
                  {hasOutputData(job.status)
                    ? `${job.actualProcessDifferenceKg.toFixed(1)} (${job.actualProcessDifferencePercent.toFixed(1)}%)`
                    : '—'}
                </td>
                <td style={{ fontFamily: 'var(--font-mono)', textAlign: 'right', fontWeight: 700, color: 'var(--brand-secondary)', backgroundColor: 'rgba(26,115,232,0.01)' }}>
                  {hasAllocationData(job.status) ? job.devnoorFinalPowderTakeKg.toFixed(1) : '—'}
                </td>
                <td style={{ fontFamily: 'var(--font-mono)', textAlign: 'right', fontWeight: 600, color: 'var(--brand-primary)', backgroundColor: 'rgba(26,115,232,0.01)' }}>
                  {hasAllocationData(job.status) ? job.customerFinalPowderOutputKg.toFixed(1) : '—'}
                </td>
                <td>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.75rem' }}>
                    <span className="status-tag status-scheduled">{job.sieveMeshSize || '60 Mesh'}</span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', color: (job.millTemperatureCelsius || 0) > 50 ? '#ea4335' : 'var(--text-secondary)' }}>
                      <Thermometer size={12} />
                      {job.millTemperatureCelsius || 45}°C
                    </span>
                  </div>
                </td>
                <td>
                  {job.grindingFeeTotal > 0 ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                      <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>{formatINR(job.grindingFeeTotal, 0)}</span>
                      {getChargeBadge(job.chargePaymentStatus)}
                    </div>
                  ) : (
                    <span style={{ color: 'var(--text-tertiary)' }}>—</span>
                  )}
                </td>
                <td>{getStatusBadge(job.status)}</td>
                <td>
                  <button className="btn-icon-only" style={{ border: 'none', background: 'none' }} title="Manage job lifecycle" onClick={() => openJobDetails(job)}>
                    <Eye size={16} />
                  </button>
                </td>
              </tr>
            ))}
            {filteredJobs.length === 0 && (
              <tr>
                <td colSpan={16} style={{ textAlign: 'center', padding: 'var(--space-6)', color: 'var(--text-secondary)' }}>
                  No grinding log entries match filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {isAddJobOpen && (
        <div style={modalOverlayStyle}>
          <div style={{ ...modalContainerStyle, width: '560px' }}>
            <div style={modalHeaderStyle}>
              <h3 style={{ margin: 0 }}>Plan Spice Grinding Job</h3>
              <button onClick={() => setIsAddJobOpen(false)} style={modalCloseBtnStyle}>&times;</button>
            </div>
            <form onSubmit={handleLaunchJob} style={modalFormStyle}>
              {formError && <div style={errorBoxStyle}>{formError}</div>}

              <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', padding: '8px 12px', backgroundColor: 'rgba(255,255,255,0.03)', borderRadius: 'var(--radius-md)' }}>
                Jobs are saved as <strong>PLANNED</strong>. No stock movement, invoice, or powder allocation until you start the job.
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.5fr', gap: 'var(--space-3)' }}>
                <div style={formGroupStyle}>
                  <label style={labelStyle}>Job Date *</label>
                  <input type="date" value={jobDate} onChange={(e) => setJobDate(e.target.value)} required style={inputStyle} />
                </div>
                <div style={formGroupStyle}>
                  <label style={labelStyle}>Customer Name (Depositor)</label>
                  <select className="select-dropdown" value={customerName} onChange={(e) => setCustomerName(e.target.value)} style={{ width: '100%', height: '40px' }}>
                    <option value="">-- DEVNOOR Internal / None --</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.companyName}>{c.companyName}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1.25fr 1fr', gap: 'var(--space-3)' }}>
                <div style={formGroupStyle}>
                  <label style={labelStyle}>Material Spice Type *</label>
                  <select className="select-dropdown" value={materialName} onChange={(e) => setMaterialName(e.target.value)} style={{ width: '100%', height: '40px' }}>
                    <option value="Guntur Red Chilli">Guntur Red Chilli</option>
                    <option value="Nizamabad Turmeric">Nizamabad Turmeric</option>
                    <option value="Coriander Seeds">Coriander Seeds</option>
                    <option value="Cumin Seeds">Cumin Seeds</option>
                  </select>
                </div>
                <div style={formGroupStyle}>
                  <label style={labelStyle}>Authorized Operator *</label>
                  <input type="text" value={operator} onChange={(e) => setOperator(e.target.value)} required style={inputStyle} />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 'var(--space-3)' }}>
                <div style={formGroupStyle}>
                  <label style={labelStyle}>Sieve Mesh Size</label>
                  <select className="select-dropdown" value={sieveMesh} onChange={(e) => setSieveMesh(e.target.value)} style={{ width: '100%', height: '40px' }}>
                    <option value="40 Mesh">40 Mesh (Coarse)</option>
                    <option value="60 Mesh">60 Mesh (Medium)</option>
                    <option value="80 Mesh">80 Mesh (Fine)</option>
                  </select>
                </div>
                <div style={formGroupStyle}>
                  <label style={labelStyle}>Expected Spindle Temp (°C)</label>
                  <input type="number" value={millTemp} onChange={(e) => setMillTemp(e.target.value)} style={inputStyle} />
                </div>
                <div style={formGroupStyle}>
                  <label style={labelStyle}>Service Rate (₹/kg)</label>
                  <input type="number" value={grindingChargePerKg} onChange={(e) => setGrindingChargePerKg(e.target.value)} style={inputStyle} disabled={!customerName} />
                </div>
              </div>

              <div style={{ border: '1px solid var(--border-color-light)', borderRadius: 'var(--radius-md)', padding: 'var(--space-3)', backgroundColor: 'var(--bg-level-2)' }}>
                <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: '8px', textTransform: 'uppercase' }}>
                  Input Mass Configuration (Kg)
                </span>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 'var(--space-2)' }}>
                  <div style={formGroupStyle}>
                    <label style={{ ...labelStyle, fontSize: '0.65rem' }}>Customer Raw (kg)</label>
                    <input type="number" step="any" value={customerRaw} onChange={(e) => setCustomerRaw(e.target.value)} style={inputStyle} />
                  </div>
                  <div style={formGroupStyle}>
                    <label style={{ ...labelStyle, fontSize: '0.65rem' }}>DEVNOOR Raw (kg)</label>
                    <input type="number" step="any" value={devnoorRaw} onChange={(e) => setDevnoorRaw(e.target.value)} style={inputStyle} />
                  </div>
                  <div style={formGroupStyle}>
                    <label style={{ ...labelStyle, fontSize: '0.65rem' }}>Process Oil (kg/L)</label>
                    <input type="number" step="any" value={oilAddition} onChange={(e) => setOilAddition(e.target.value)} style={inputStyle} />
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '10px', fontSize: '0.8rem' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Total Material Input: <strong>{totalRawInputKg.toFixed(1)} kg</strong></span>
                  <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>Total Physical Process Input: <strong>{totalPhysicalInputKg.toFixed(1)} kg</strong></span>
                </div>
              </div>

              {customerName && (
                <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                  Estimated service fee at reconciliation: <strong style={{ color: '#a855f7' }}>{formatINR(grindingFeeTotal)}</strong>
                  {' '}(invoice created at reconciliation, not at planning)
                </div>
              )}

              <div style={modalFooterStyle}>
                <button type="button" className="btn-action-secondary" onClick={() => setIsAddJobOpen(false)}>Cancel</button>
                <button type="submit" className="btn-action-primary">Save Planned Job</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {selectedJob && (
        <div style={modalOverlayStyle}>
          <div style={{ ...modalContainerStyle, width: '520px' }}>
            <div style={modalHeaderStyle}>
              <h3 style={{ margin: 0 }}>Grinding Run #{selectedJob.id}</h3>
              <button onClick={() => setSelectedJob(null)} style={modalCloseBtnStyle}>&times;</button>
            </div>
            <div style={{ padding: 'var(--space-4)', fontSize: '0.85rem', display: 'flex', flexDirection: 'column', gap: 'var(--space-3)', maxHeight: '85vh', overflowY: 'auto' }}>
              {actionError && <div style={errorBoxStyle}>{actionError}</div>}

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Lifecycle Status</span>
                {getStatusBadge(selectedJob.status)}
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-color-light)', paddingBottom: '8px' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Material</span>
                <strong>{selectedJob.materialName}</strong>
              </div>
              {selectedJob.customerName && (
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-color-light)', paddingBottom: '8px' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Customer</span>
                  <strong style={{ color: '#a855f7' }}>{selectedJob.customerName}</strong>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-color-light)', paddingBottom: '8px' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Operator / Date</span>
                <strong>{selectedJob.operator} · {selectedJob.date}</strong>
              </div>

              <div style={{ padding: '10px', backgroundColor: 'var(--bg-level-2)', borderRadius: 'var(--radius-md)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px' }}>
                  <strong style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: 'var(--text-secondary)' }}>Input Weights</strong>
                  {selectedJob.status !== 'PLANNED' && selectedJob.status !== 'CANCELLED' && (
                    <span title="Locked after job start">
                      <Lock size={12} style={{ color: 'var(--text-tertiary)' }} />
                    </span>
                  )}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px', fontFamily: 'var(--font-mono)', fontSize: '0.8rem' }}>
                  <div><span style={{ fontSize: '0.7rem', display: 'block', color: 'var(--text-secondary)' }}>Customer Raw</span><strong>{selectedJob.customerRawMaterialKg} kg</strong></div>
                  <div><span style={{ fontSize: '0.7rem', display: 'block', color: 'var(--text-secondary)' }}>DEVNOOR Raw</span><strong>{selectedJob.devnoorRawMaterialAddedKg} kg</strong></div>
                  <div><span style={{ fontSize: '0.7rem', display: 'block', color: 'var(--text-secondary)' }}>Process Oil</span><strong>{selectedJob.oilOrProcessAdditionKg} kg</strong></div>
                </div>
              </div>

              {hasOutputData(selectedJob.status) && (
                <div style={{ padding: '10px', backgroundColor: 'rgba(26,115,232,0.05)', borderRadius: 'var(--radius-md)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px' }}>
                    <strong style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: 'var(--brand-primary)' }}>Process Output</strong>
                    {hasAllocationData(selectedJob.status) && (
                      <span title="Locked after reconciliation">
                        <Lock size={12} style={{ color: 'var(--text-tertiary)' }} />
                      </span>
                    )}
                  </div>
                  <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8rem' }}>
                    Final Powder: <strong>{selectedJob.finalPowderOutputKg.toFixed(2)} kg</strong>
                    {' · '}Diff: <strong style={{ color: '#ea4335' }}>{selectedJob.actualProcessDifferenceKg.toFixed(2)} kg ({selectedJob.actualProcessDifferencePercent.toFixed(1)}%)</strong>
                    {' · '}{selectedJob.sieveMeshSize} / {selectedJob.millTemperatureCelsius}°C
                  </div>
                </div>
              )}

              {hasAllocationData(selectedJob.status) && (
                <div style={{ padding: '10px', backgroundColor: 'rgba(26,115,232,0.05)', borderRadius: 'var(--radius-md)' }}>
                  <strong style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: 'var(--brand-primary)', display: 'block', marginBottom: '6px' }}>Powder Allocation (Locked)</strong>
                  <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8rem' }}>
                    DEVNOOR Take: <strong style={{ color: 'var(--brand-secondary)' }}>{selectedJob.devnoorFinalPowderTakeKg.toFixed(2)} kg</strong>
                    {' · '}Customer Yield: <strong style={{ color: 'var(--brand-primary)' }}>{selectedJob.customerFinalPowderOutputKg.toFixed(2)} kg</strong>
                  </div>
                  {selectedJob.grindingFeeTotal > 0 && (
                    <div style={{ marginTop: '8px', fontSize: '0.8rem' }}>
                      Service Fee: <strong style={{ color: '#a855f7' }}>{formatINR(selectedJob.grindingFeeTotal)}</strong>
                      {selectedJob.chargeInvoiceId && <> · Invoice: <button className="btn-action-secondary" onClick={() => navigateToRecord('sales', selectedJob.chargeInvoiceId!)}>{selectedJob.chargeInvoiceId}</button></>}
                    </div>
                  )}
                </div>
              )}

              {selectedJob.status === 'PLANNED' && (
                <div style={actionPanelStyle}>
                  <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                    Start grinding to deduct DEVNOOR raw material and process oil/additives from inventory. Customer raw is never deducted.
                  </p>
                  <div style={{ display: 'flex', gap: '8px', marginTop: '10px' }}>
                    <button type="button" className="btn-action-primary" onClick={handleStartJob} disabled={actionPending}>
                      <Play size={14} /> Start Job
                    </button>
                    <button type="button" className="btn-action-secondary" onClick={handleCancelJob} disabled={actionPending}>
                      <XCircle size={14} /> Cancel Job
                    </button>
                  </div>
                </div>
              )}

              {selectedJob.status === 'IN_PROGRESS' && (
                <div style={actionPanelStyle}>
                  <Play size={16} className="spinning" style={{ color: '#0ebb6c' }} />
                  <span style={{ color: '#0ebb6c', fontWeight: 600, marginBottom: '8px', display: 'block' }}>Mill Active — Grinding In Progress</span>
                  <div style={formGroupStyle}>
                    <label style={labelStyle}>Final Processed Powder (kg) *</label>
                    <input type="number" step="any" value={completeFinalOutput} onChange={(e) => setCompleteFinalOutput(e.target.value)} style={inputStyle} placeholder="Measured final weight" />
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-2)' }}>
                    <div style={formGroupStyle}>
                      <label style={labelStyle}>Sieve Mesh</label>
                      <select className="select-dropdown" value={completeSieve} onChange={(e) => setCompleteSieve(e.target.value)} style={{ width: '100%', height: '40px' }}>
                        <option value="40 Mesh">40 Mesh</option>
                        <option value="60 Mesh">60 Mesh</option>
                        <option value="80 Mesh">80 Mesh</option>
                      </select>
                    </div>
                    <div style={formGroupStyle}>
                      <label style={labelStyle}>Mill Temp (°C)</label>
                      <input type="number" value={completeTemp} onChange={(e) => setCompleteTemp(e.target.value)} style={inputStyle} />
                    </div>
                  </div>
                  <button type="button" className="btn-action-primary" onClick={handleCompleteJob} disabled={actionPending} style={{ marginTop: '8px' }}>
                    <CheckCircle size={14} /> Complete Job
                  </button>
                </div>
              )}

              {selectedJob.status === 'COMPLETED' && (
                <div style={{ ...actionPanelStyle, backgroundColor: 'rgba(168, 85, 247, 0.04)', borderColor: 'rgba(168, 85, 247, 0.25)' }}>
                  <strong style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: '#a855f7', display: 'block', marginBottom: '8px' }}>Reconciliation</strong>
                  <p style={{ margin: '0 0 8px', fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                    Enter DEVNOOR final powder take (authoritative). Suggested value is proportional only.
                  </p>
                  <div style={formGroupStyle}>
                    <label style={labelStyle}>DEVNOOR Final Powder Take (kg) *</label>
                    <input
                      type="number"
                      step="any"
                      value={reconcileTake}
                      onChange={(e) => { setReconcileTake(e.target.value); setIsTakeOverridden(true); }}
                      style={{ ...inputStyle, borderColor: 'var(--brand-secondary)', fontWeight: 700 }}
                    />
                    <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>
                      Suggested: {reconcileSuggestedTake.toFixed(2)} kg
                      {isTakeOverridden && <span style={{ color: 'var(--brand-secondary)', marginLeft: '4px' }}>(OVERRIDDEN)</span>}
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                    <input type="checkbox" id="reconcileIncOil" checked={reconcileIncludeOil} onChange={(e) => setReconcileIncludeOil(e.target.checked)} />
                    <label htmlFor="reconcileIncOil" style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', cursor: 'pointer' }}>
                      Include oil in DEVNOOR contribution ratio (suggestion only)
                    </label>
                  </div>
                  {selectedJob.customerName && (
                    <div style={formGroupStyle}>
                      <label style={labelStyle}>Grinding Rate (₹/kg)</label>
                      <input type="number" value={reconcileChargePerKg} onChange={(e) => setReconcileChargePerKg(e.target.value)} style={inputStyle} />
                      <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>
                        Customer yield: {(Math.max(0, selectedJob.finalPowderOutputKg - (parseFloat(reconcileTake) || 0))).toFixed(2)} kg
                      </span>
                    </div>
                  )}
                  <button type="button" className="btn-action-primary" onClick={handleReconcileJob} disabled={actionPending}>
                    <IndianRupee size={14} /> Reconcile &amp; Invoice
                  </button>
                </div>
              )}

              {selectedJob.status === 'RECONCILED' && (
                <div style={actionPanelStyle}>
                  <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                    Job reconciled. Stock take-in and service invoice (if applicable) have been applied. Close administratively when done.
                  </p>
                  <button type="button" className="btn-action-primary" onClick={handleCloseJob} disabled={actionPending} style={{ marginTop: '10px' }}>
                    <CheckCircle size={14} /> Close Job
                  </button>
                </div>
              )}

              {selectedJob.status === 'CLOSED' && (
                <div style={{ padding: 'var(--space-3)', backgroundColor: 'rgba(14,187,108,0.05)', borderRadius: 'var(--radius-md)', textAlign: 'center', color: '#0ebb6c', fontWeight: 600 }}>
                  Job lifecycle complete — no further actions.
                </div>
              )}

              {selectedJob.status === 'CANCELLED' && (
                <div style={{ padding: 'var(--space-3)', backgroundColor: 'rgba(234,67,53,0.05)', borderRadius: 'var(--radius-md)', textAlign: 'center', color: '#ea4335', fontWeight: 600 }}>
                  Job cancelled — no inventory or billing impact.
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '10px' }}>
                <button className="btn-action-secondary" onClick={() => setSelectedJob(null)}>Dismiss</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const errorBoxStyle: React.CSSProperties = {
  backgroundColor: 'rgba(234, 67, 53, 0.12)',
  border: '1px solid rgba(234, 67, 53, 0.35)',
  color: '#ea4335',
  padding: '10px 12px',
  borderRadius: 'var(--radius-md)',
  fontSize: '0.8rem',
  fontWeight: 600,
};

const actionPanelStyle: React.CSSProperties = {
  padding: '12px',
  backgroundColor: 'rgba(14,187,108,0.04)',
  border: '1px solid rgba(14,187,108,0.2)',
  borderRadius: 'var(--radius-md)',
};

const modalOverlayStyle: React.CSSProperties = {
  position: 'fixed',
  top: 0,
  left: 0,
  right: 0,
  bottom: 0,
  backgroundColor: 'rgba(0, 0, 0, 0.5)',
  backdropFilter: 'blur(10px)',
  WebkitBackdropFilter: 'blur(10px)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  zIndex: 1000,
};

const modalContainerStyle: React.CSSProperties = {
  backgroundColor: 'var(--glass-bg)',
  backdropFilter: 'blur(var(--glass-blur))',
  border: '1px solid var(--glass-border)',
  borderRadius: 'var(--radius-xl)',
  width: '460px',
  boxShadow: 'var(--shadow-xl), 0 0 30px rgba(0, 0, 0, 0.5)',
  display: 'flex',
  flexDirection: 'column',
  overflow: 'hidden',
};

const modalHeaderStyle: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  padding: 'var(--space-4)',
  borderBottom: '1px solid var(--border-color-light)',
  backgroundColor: 'rgba(255, 255, 255, 0.02)',
};

const modalCloseBtnStyle: React.CSSProperties = {
  fontSize: '1.5rem',
  fontWeight: 400,
  lineHeight: 1,
  color: 'var(--text-secondary)',
  cursor: 'pointer',
  background: 'none',
  border: 'none',
};

const modalFormStyle: React.CSSProperties = {
  padding: 'var(--space-4)',
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--space-4)',
  maxHeight: '85vh',
  overflowY: 'auto',
};

const formGroupStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--space-2)',
};

const labelStyle: React.CSSProperties = {
  fontSize: '0.75rem',
  fontWeight: 700,
  color: 'var(--text-secondary)',
  textTransform: 'uppercase',
  letterSpacing: '0.05em',
};

const inputStyle: React.CSSProperties = {
  backgroundColor: 'rgba(255, 255, 255, 0.03)',
  border: '1px solid var(--border-color)',
  borderRadius: 'var(--radius-md)',
  padding: '0 var(--space-3)',
  height: '40px',
  fontSize: '0.85rem',
  color: 'var(--text-primary)',
  outline: 'none',
  width: '100%',
};

const modalFooterStyle: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'flex-end',
  gap: 'var(--space-2)',
  marginTop: 'var(--space-2)',
  paddingTop: 'var(--space-4)',
  borderTop: '1px solid var(--border-color-light)',
};
