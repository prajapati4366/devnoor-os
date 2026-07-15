import React from 'react';
import { 
  TrendingUp, 
  TrendingDown, 
  DollarSign, 
  Package, 
  Cpu, 
  Layers, 
  Clock, 
  Play
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { formatINR } from '../../utils/currency';
import './Dashboard.css';

interface KPIProps {
  title: string;
  value: string;
  change: string;
  isPositive: boolean;
  icon: React.ComponentType<{ className?: string; size?: number }>;
  iconColor: string;
}

const KPICard: React.FC<KPIProps> = ({ title, value, change, isPositive, icon: Icon, iconColor }) => {
  return (
    <div className="kpi-card">
      <div className="kpi-card-header">
        <span className="kpi-title">{title}</span>
        <div className="kpi-icon-wrapper" style={{ backgroundColor: `${iconColor}15`, color: iconColor }}>
          <Icon size={20} />
        </div>
      </div>
      <div className="kpi-card-body">
        <span className="kpi-value">{value}</span>
        <div className={`kpi-change ${isPositive ? 'positive' : 'negative'}`}>
          {isPositive ? <TrendingUp size={14} /> : <TrendingDown size={14} />}
          <span>{change}</span>
        </div>
      </div>
    </div>
  );
};

export const Dashboard: React.FC = () => {
  const { payments, purchasePayments, expensePayments, grindingJobs, productionJobs, blendingBatches, inventory, expenses, auditEvents } = useApp();

  // Metrics
  const cashCollected = payments.reduce((a, p) => a + p.amount, 0);
  const supplierPaid = purchasePayments.reduce((a, p) => a + p.amount, 0);
  const expensePaid = expensePayments.reduce((a, p) => a + p.amount, 0);
  const netCashMovement = cashCollected - supplierPaid - expensePaid;
  
  const activeProductionCount = productionJobs.filter(j => j.status === 'IN_PROGRESS').length;
  const totalProductionJobsCount = productionJobs.length;

  const activeGrindingCount = grindingJobs.filter(j => j.status === 'IN_PROGRESS').length;

  const lowStockCount = inventory.filter(item => item.stock < item.minStock).length;

  const grindingProgress = (status: string) => {
    switch (status) {
      case 'CLOSED':
      case 'RECONCILED':
        return 100;
      case 'COMPLETED':
        return 75;
      case 'IN_PROGRESS':
        return 45;
      case 'PLANNED':
        return 10;
      default:
        return 0;
    }
  };

  const grindingQueue = grindingJobs.map(job => ({
    id: job.id,
    name: `${job.materialName} Grinding`,
    meta: `Job #${job.id} • Operator: ${job.operator} • Temp: ${job.millTemperatureCelsius || 45}°C`,
    status: job.status as string,
    progress: grindingProgress(job.status),
  }));

  const productionQueue = productionJobs.map(job => ({
    id: job.id,
    name: job.productName,
    meta: `Job #${job.id} • Line: ${job.line} • Target: ${job.plannedQuantity.toLocaleString()}`,
    status: job.status as string,
    progress: job.status === 'PLANNED' ? 0 : job.status === 'IN_PROGRESS' || job.status === 'PAUSED' ? 35 : job.status === 'COMPLETED' ? 80 : 100
  }));

  const blendingQueue = blendingBatches.map(batch => ({
    id: batch.id,
    name: batch.outputName,
    meta: `Batch #${batch.id} • Operator: ${batch.operator} • Target: ${batch.plannedOutputKg.toLocaleString()} kg`,
    status: batch.status as string,
    progress: batch.status === 'PLANNED' ? 0 : batch.status === 'IN_PROGRESS' ? 45 : batch.status === 'COMPLETED' ? 80 : 100
  }));

  const combinedQueue = [...grindingQueue, ...productionQueue, ...blendingQueue].slice(0, 4);

  // Cash activity comes only from explicit payment records.
  const cashInLedger = payments.map(p => ({ target: p.customerName, date: p.paymentDate, ref: `Customer payment • ${p.invoiceId}`, amount: p.amount, type: 'sale' as const }));
  const supplierLedger = purchasePayments.map(p => ({ target: p.supplierName, date: p.paymentDate, ref: `Supplier payment • ${p.purchaseId}`, amount: -p.amount, type: 'purchase' as const }));
  const expenseLedger = expensePayments.map(p => ({ target: expenses.find(e => e.id === p.expenseId)?.description || p.expenseId, date: p.paymentDate, ref: `Expense payment • ${p.expenseId}`, amount: -p.amount, type: 'expense' as const }));
  const combinedLedger = [...cashInLedger, ...supplierLedger, ...expenseLedger].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,4);

  return (
    <div className="dashboard-view">
      {/* View Header */}
      <div className="view-header">
        <div>
          <h2 className="view-title">Command Center</h2>
          <p className="view-subtitle">Real-time overview of DEVNOOR OS spice inventory levels, active grinding lines, and sales invoices.</p>
        </div>
      </div>

      {auditEvents.length > 0 && <div className="dashboard-panel" style={{marginBottom: 20}}><div className="panel-header"><h3 className="panel-title">Recent Activity</h3></div><div className="panel-body"><div className="activity-list">{auditEvents.slice(0,4).map(event => <div className="activity-item" key={event.id}><div className="activity-status completed"><Clock size={12}/></div><div className="activity-details"><span className="activity-name">{event.summary}</span><span className="activity-meta">{event.actor} • {new Date(event.timestamp).toLocaleString()} • {event.recordId}</span></div></div>)}</div></div></div>}

      {/* KPI Grid */}
      <div className="kpi-grid">
        <KPICard 
          title="Cash Collected" 
          value={formatINR(cashCollected)} 
          change={`Net cash movement ${formatINR(netCashMovement)}`} 
          isPositive={true} 
          icon={DollarSign} 
          iconColor="#3b82f6"
        />
        <KPICard 
          title="Active Packing Lines" 
          value={`${activeProductionCount} / ${totalProductionJobsCount} Running`} 
          change={`${activeProductionCount} production job${activeProductionCount === 1 ? '' : 's'} currently active`} 
          isPositive={true} 
          icon={Cpu} 
          iconColor="#a855f7"
        />
        <KPICard 
          title="Active Grinding Mills" 
          value={`${activeGrindingCount} Mills Run`} 
          change={`${activeGrindingCount} grinding job${activeGrindingCount === 1 ? '' : 's'} currently active`} 
          isPositive={true} 
          icon={Layers} 
          iconColor="#f59e0b"
        />
        <KPICard 
          title="Critical Stock Warnings" 
          value={`${lowStockCount} Materials`} 
          change={lowStockCount > 0 ? "Needs restock order" : "All stocks healthy"} 
          isPositive={lowStockCount === 0} 
          icon={Package} 
          iconColor="#ef4444"
        />
      </div>

      {/* Dashboard Content Grid */}
      <div className="dashboard-grid">
        {/* Left Side: Active Production & Grinding Queue */}
        <div className="dashboard-panel">
          <div className="panel-header">
            <h3 className="panel-title">Operations Queue</h3>
          </div>
          <div className="panel-body">
            <div className="activity-list">
              {combinedQueue.map(item => (
                <div className="activity-item" key={item.id}>
                  <div className={`activity-status ${item.status === 'IN_PROGRESS' ? 'running' : (item.status === 'CLOSED' || item.status === 'RECONCILED' ? 'completed' : 'pending')}`}>
                    {item.status === 'IN_PROGRESS' ? (
                      <Play size={12} className="spinning" />
                    ) : (
                      <Clock size={12} />
                    )}
                  </div>
                  <div className="activity-details">
                    <span className="activity-name">{item.name}</span>
                    <span className="activity-meta">{item.meta}</span>
                  </div>
                  <div className="activity-progress">
                    {item.status === 'PLANNED' ? (
                      <span className="status-tag status-scheduled">Scheduled</span>
                    ) : (
                      <>
                        <span className="progress-text">{item.progress}% Completed</span>
                        <div className="progress-bar-container">
                          <div 
                            className="progress-bar" 
                            style={{ 
                              width: `${item.progress}%`,
                              backgroundColor: item.status === 'PAUSED' ? 'var(--brand-secondary)' :
                                               item.status === 'COMPLETED' || item.status === 'CLOSED' || item.status === 'RECONCILED' ? '#0ebb6c' : 'var(--brand-primary)'
                            }}
                          ></div>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              ))}
              {combinedQueue.length === 0 && (
                <div style={{ padding: 'var(--space-4)', textAlign: 'center', color: 'var(--text-secondary)' }}>
                  No active operations queue items.
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right Side: Ledger Overview */}
        <div className="dashboard-panel">
          <div className="panel-header">
            <h3 className="panel-title">Recent Transactions Ledger</h3>
          </div>
          <div className="panel-body">
            <div className="ledger-list">
              {combinedLedger.map((row, index) => (
                <div className="ledger-row" key={index}>
                  <div className="ledger-info">
                    <span className="ledger-target">{row.target}</span>
                    <span className="ledger-date">{row.date} • {row.ref}</span>
                  </div>
                  <div className={`ledger-financial ${row.type}`}>
                    <span className="financial-amount">
                      {row.amount > 0 ? '+' : ''}{formatINR(row.amount)}
                    </span>
                    <span className="financial-label" style={{ textTransform: 'capitalize' }}>
                      {row.type === 'sale' ? 'Cash In' : 'Cash Out'}
                    </span>
                  </div>
                </div>
              ))}
              {combinedLedger.length === 0 && (
                <div style={{ padding: 'var(--space-4)', textAlign: 'center', color: 'var(--text-secondary)' }}>
                  No transactions logged in system ledger.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
