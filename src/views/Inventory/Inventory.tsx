import React, { useEffect, useState } from 'react';
import { Search, Plus, AlertTriangle, ArrowUpRight, ArrowDownRight, History, Layers } from 'lucide-react';
import { formatINR } from '../../utils/currency';
import { useApp } from '../../context/AppContext';
import type { InventoryItem } from '../../types';
import { useRecordNavigation } from '../../context/RecordNavigation';

export const Inventory: React.FC = () => {
  const { inventory, transactions, addInventoryItem, adjustStock, activeMasterOptions } = useApp();
  const { focus, navigateToRecord } = useRecordNavigation();
  useEffect(() => { if (focus?.module === 'inventory') { setSearchTerm(focus.recordId); setActiveTab('directory'); } }, [focus?.nonce]);
  
  // Navigation Tabs
  const [activeTab, setActiveTab] = useState<'directory' | 'ledger'>('directory');
  
  // Filtering states
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [ownershipFilter, setOwnershipFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');

  // Modal display states
  const [isInwardModalOpen, setIsInwardModalOpen] = useState(false);
  const [isOutwardModalOpen, setIsOutwardModalOpen] = useState(false);
  const [isAddSkuOpen, setIsAddSkuOpen] = useState(false);

  // Form states - Inward
  const [inwardSku, setInwardSku] = useState('');
  const [inwardQty, setInwardQty] = useState('');
  const [inwardOperator, setInwardOperator] = useState('Nooruddin Owner');
  const [inwardRef, setInwardRef] = useState('');
  const [inwardNotes, setInwardNotes] = useState('');

  // Form states - Outward/Adjust
  const [outwardSku, setOutwardSku] = useState('');
  const [outwardQty, setOutwardQty] = useState('');
  const [outwardType, setOutwardType] = useState<'MANUAL_OUT' | 'ADJUSTMENT'>('MANUAL_OUT');
  const [outwardOperator, setOutwardOperator] = useState('Nooruddin Owner');
  const [outwardNotes, setOutwardNotes] = useState('');
  const [formError, setFormError] = useState('');

  // Form states - Add SKU
  const [newSku, setNewSku] = useState('');
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState<InventoryItem['category']>('Raw Spices');
  const [newStock, setNewStock] = useState('0');
  const [newMinStock, setNewMinStock] = useState('100');
  const [newUnit, setNewUnit] = useState<InventoryItem['unit']>('kg');
  const [newPrice, setNewPrice] = useState('0');
  const [newOwnership, setNewOwnership] = useState<InventoryItem['ownership']>('DEVNOOR');
  const [newCustomerName, setNewCustomerName] = useState('');

  // Form submit handlers
  const handleInwardSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!inwardSku || !inwardQty || parseFloat(inwardQty) <= 0) return;
    const result = adjustStock(
      inwardSku, 
      parseFloat(inwardQty), 
      'MANUAL_IN', 
      inwardOperator, 
      inwardRef || undefined, 
      inwardNotes || undefined,
      'manual'
    );
    if (!result.success) {
      setFormError(result.error || 'Stock in failed.');
      return;
    }
    setInwardSku('');
    setInwardQty('');
    setInwardRef('');
    setInwardNotes('');
    setIsInwardModalOpen(false);
  };

  const handleOutwardSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!outwardSku || !outwardQty || parseFloat(outwardQty) <= 0) return;
    if (!outwardNotes.trim()) {
      setFormError('A reason / note is required for stock-out or adjustment.');
      return;
    }
    const result = adjustStock(
      outwardSku, 
      -parseFloat(outwardQty), 
      outwardType, 
      outwardOperator, 
      undefined, 
      outwardNotes.trim(),
      outwardType === 'ADJUSTMENT' ? 'adjustment' : 'manual'
    );
    if (!result.success) {
      setFormError(result.error || 'Stock out rejected.');
      return;
    }
    setOutwardSku('');
    setOutwardQty('');
    setOutwardNotes('');
    setIsOutwardModalOpen(false);
  };

  const handleAddSkuSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!newSku.trim() || !newName.trim()) { setFormError('SKU and item name are required.'); return; }
    const stock = Number(newStock), minStock = Number(newMinStock), price = Number(newPrice);
    if (!Number.isFinite(stock) || stock < 0) { setFormError('Opening stock must be 0 or greater.'); return; }
    if (!Number.isFinite(minStock) || minStock < 0) { setFormError('Minimum stock warning must be 0 or greater.'); return; }
    if (!Number.isFinite(price) || price < 0) { setFormError('Unit cost price must be 0 or greater.'); return; }
    
    const today = new Date().toISOString().split('T')[0];
    const item: InventoryItem = {
      sku: newSku.toUpperCase(),
      name: newName,
      category: newCategory,
      stock,
      minStock,
      unit: newUnit,
      price,
      lastUpdated: today,
      ownership: newOwnership,
      customerName: newOwnership === 'Customer-Owned' ? newCustomerName : undefined
    };
    
    const result = addInventoryItem(item);
    if (!result.success) { setFormError(result.error || 'Could not add inventory item.'); return; }
    
    // Reset & close
    setNewSku('');
    setNewName('');
    setNewStock('0');
    setNewMinStock('100');
    setNewPrice('0');
    setNewCustomerName('');
    setIsAddSkuOpen(false);
  };

  // Calculations for metric tags
  const totalValuedItems = inventory.filter(item => item.ownership === 'DEVNOOR').length;
  const devnoorValuation = inventory
    .filter(item => item.ownership === 'DEVNOOR')
    .reduce((acc, curr) => acc + (curr.stock * curr.price), 0);
  
  const customerDepositsKg = inventory
    .filter(item => item.ownership === 'Customer-Owned' && item.unit === 'kg')
    .reduce((acc, curr) => acc + curr.stock, 0);

  const lowStockCount = inventory.filter(item => item.stock < item.minStock).length;

  const categories = ['All', ...Array.from(new Set([...activeMasterOptions('inventoryCategory').map(x=>x.name), ...inventory.map(x=>x.category)]))];

  // Filters logic
  const filteredItems = inventory.filter(item => {
    const matchesSearch = item.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
                          item.sku.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          (item.customerName && item.customerName.toLowerCase().includes(searchTerm.toLowerCase()));
    
    const matchesCategory = categoryFilter === 'All' || item.category === categoryFilter;
    const matchesOwnership = ownershipFilter === 'All' || item.ownership === ownershipFilter;
    
    const isLowStock = item.stock < item.minStock;
    const matchesStatus = statusFilter === 'All' || 
                         (statusFilter === 'Low Stock' && isLowStock) || 
                         (statusFilter === 'Healthy' && !isLowStock);

    return matchesSearch && matchesCategory && matchesOwnership && matchesStatus;
  });

  return (
    <div className="view-container">
      {/* Header Row */}
      <div className="view-header-row">
        <div>
          <h2 className="view-title-text">Spice Inventory Center</h2>
          <p className="view-desc-text">Manage wholesale raw spices, customer spice deposits, processing oils, and finished packaged masalas.</p>
        </div>
        <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
          <button 
            className={`btn-action-secondary ${activeTab === 'directory' ? 'active' : ''}`}
            onClick={() => setActiveTab('directory')}
            style={{ borderColor: activeTab === 'directory' ? 'var(--brand-primary)' : 'var(--border-color)' }}
          >
            <Layers size={14} />
            <span>Inventory Directory</span>
          </button>
          <button 
            className={`btn-action-secondary ${activeTab === 'ledger' ? 'active' : ''}`}
            onClick={() => setActiveTab('ledger')}
            style={{ borderColor: activeTab === 'ledger' ? 'var(--brand-primary)' : 'var(--border-color)' }}
          >
            <History size={14} />
            <span>Stock Ledger</span>
          </button>
          <button 
            className="btn-action-primary"
            onClick={() => { setFormError(''); setIsAddSkuOpen(true); }}
          >
            <Plus size={14} />
            <span>Add New SKU</span>
          </button>
        </div>
      </div>

      {/* Mini KPI Cards */}
      <div className="kpi-grid">
        <div className="kpi-card" style={{ padding: 'var(--space-3) var(--space-4)' }}>
          <div className="kpi-card-header">
            <span className="kpi-title" style={{ fontSize: '0.7rem' }}>DEVNOOR SKUs</span>
          </div>
          <span className="kpi-value" style={{ fontSize: '1.25rem' }}>{totalValuedItems} Products</span>
        </div>
        <div className="kpi-card" style={{ padding: 'var(--space-3) var(--space-4)' }}>
          <div className="kpi-card-header">
            <span className="kpi-title" style={{ fontSize: '0.7rem' }}>DEVNOOR Stock Valuation</span>
          </div>
          <span className="kpi-value" style={{ fontSize: '1.25rem' }}>{formatINR(devnoorValuation)}</span>
        </div>
        <div className="kpi-card" style={{ padding: 'var(--space-3) var(--space-4)' }}>
          <div className="kpi-card-header">
            <span className="kpi-title" style={{ fontSize: '0.7rem' }}>Client Deposits (Whole Spices)</span>
          </div>
          <span className="kpi-value" style={{ fontSize: '1.25rem', color: 'var(--brand-secondary)' }}>
            {customerDepositsKg.toLocaleString('en-IN')} kg
          </span>
        </div>
        <div className="kpi-card" style={{ padding: 'var(--space-3) var(--space-4)' }}>
          <div className="kpi-card-header">
            <span className="kpi-title" style={{ fontSize: '0.7rem' }}>Alert Warnings</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span className="kpi-value" style={{ fontSize: '1.25rem', color: lowStockCount > 0 ? '#ff9900' : 'var(--text-primary)' }}>
              {lowStockCount} SKU{lowStockCount !== 1 ? 's' : ''}
            </span>
            {lowStockCount > 0 && <AlertTriangle size={16} style={{ color: '#ff9900' }} />}
          </div>
        </div>
      </div>

      {activeTab === 'directory' ? (
        <>
          {/* Search & Filter Bar */}
          <div className="filter-strip">
            <div className="filter-left">
              <div className="search-field">
                <Search size={16} style={{ color: 'var(--text-tertiary)' }} />
                <input 
                  type="text" 
                  placeholder="Filter by SKU, description or customer..." 
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </div>
              <select 
                className="select-dropdown" 
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
              >
                {categories.map(cat => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>
              <select 
                className="select-dropdown" 
                value={ownershipFilter}
                onChange={(e) => setOwnershipFilter(e.target.value)}
              >
                <option value="All">All Ownership</option>
                <option value="DEVNOOR">DEVNOOR Owned</option>
                <option value="Customer-Owned">Customer-Owned</option>
              </select>
              <select 
                className="select-dropdown" 
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="All">All Statuses</option>
                <option value="Healthy">Healthy Stock</option>
                <option value="Low Stock">Low Stock</option>
              </select>
            </div>
            <div className="filter-right">
              <button 
                className="btn-action-secondary" 
                onClick={() => { setFormError(''); setIsInwardModalOpen(true); }}
                style={{ padding: '0 var(--space-3)', height: '36px' }}
              >
                <ArrowUpRight size={14} style={{ color: '#0ebb6c' }} />
                <span>Stock In</span>
              </button>
              <button 
                className="btn-action-secondary" 
                onClick={() => { setFormError(''); setIsOutwardModalOpen(true); }}
                style={{ padding: '0 var(--space-3)', height: '36px' }}
              >
                <ArrowDownRight size={14} style={{ color: '#d93025' }} />
                <span>Stock Out / Adjust</span>
              </button>
            </div>
          </div>

          {/* Inventory Data Table */}
          <div className="data-grid-panel">
            <table className="base-table">
              <thead>
                <tr>
                  <th>SKU</th>
                  <th>Material / Item Description</th>
                  <th>Category</th>
                  <th>Ownership</th>
                  <th>Current Stock</th>
                  <th>Min Stock</th>
                  <th>Unit Cost</th>
                  <th>Asset Value</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {filteredItems.map(item => {
                  const isLowStock = item.stock < item.minStock;
                  const itemValuation = item.ownership === 'DEVNOOR' ? item.stock * item.price : 0;
                  return (
                    <tr key={item.sku}>
                      <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>{item.sku}</td>
                      <td>
                        <div>
                          <span style={{ fontWeight: 600, display: 'block' }}>{item.name}</span>
                          {item.ownership === 'Customer-Owned' && (
                            <span style={{ fontSize: '0.7rem', color: 'var(--brand-secondary)', fontWeight: 500 }}>
                              Client: {item.customerName}
                            </span>
                          )}
                        </div>
                      </td>
                      <td>{item.category}</td>
                      <td>
                        <span className={`status-tag`} style={{ 
                          fontSize: '0.65rem', 
                          padding: '3px 8px', 
                          borderRadius: 'var(--radius-full)',
                          backgroundColor: item.ownership === 'DEVNOOR' ? 'rgba(59, 130, 246, 0.12)' : 'rgba(168, 85, 247, 0.12)',
                          color: item.ownership === 'DEVNOOR' ? '#3b82f6' : '#a855f7',
                          border: `1px solid ${item.ownership === 'DEVNOOR' ? 'rgba(59, 130, 246, 0.25)' : 'rgba(168, 85, 247, 0.25)'}`,
                          fontWeight: 700,
                          letterSpacing: '0.05em'
                        }}>
                          {item.ownership}
                        </span>
                      </td>
                      <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>
                        {item.stock.toLocaleString('en-IN')} {item.unit}
                      </td>
                      <td style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-secondary)' }}>
                        {item.minStock > 0 ? `${item.minStock.toLocaleString('en-IN')} ${item.unit}` : 'N/A'}
                      </td>
                      <td style={{ fontFamily: 'var(--font-mono)' }}>
                        {item.ownership === 'DEVNOOR' ? formatINR(item.price) : '—'}
                      </td>
                      <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>
                        {item.ownership === 'DEVNOOR' ? formatINR(itemValuation) : '—'}
                      </td>
                      <td>
                        {isLowStock ? (
                          <span className="badge status-red">
                            <span className="badge-dot-indicator"></span>
                            Low Stock
                          </span>
                        ) : (
                          <span className="badge status-green">
                            <span className="badge-dot-indicator"></span>
                            Healthy
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {filteredItems.length === 0 && (
                  <tr>
                    <td colSpan={9} style={{ textAlign: 'center', padding: 'var(--space-6)', color: 'var(--text-secondary)' }}>
                      No inventory items match search/filter guidelines.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <>
          {/* LEDGER TAB */}
          <div className="filter-strip">
            <div className="filter-left">
              <span style={{ fontWeight: 600, fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                System Audit Ledger (History of Inwards, Outwards, Grinding, and Packing)
              </span>
            </div>
          </div>

          <div className="data-grid-panel">
            <table className="base-table">
              <thead>
                <tr>
                  <th>Transaction ID</th>
                  <th>Date</th>
                  <th>SKU</th>
                  <th>Item Name</th>
                  <th>Action Type</th>
                  <th>Quantity</th>
                  <th>Ref ID</th>
                  <th>Operator</th>
                  <th>Notes / Context</th>
                </tr>
              </thead>
              <tbody>
                {transactions.map(txn => {
                  let badgeClass = 'status-gray';
                  const inbound = ['PURCHASE_IN', 'PRODUCTION_OUTPUT', 'GRINDING_DEV_TAKE_IN', 'MANUAL_IN'];
                  const outbound = ['SALE_OUT', 'PRODUCTION_CONSUMPTION', 'GRINDING_DEV_RAW_OUT', 'MANUAL_OUT'];
                  if (inbound.includes(txn.type)) {
                    badgeClass = 'status-green';
                  } else if (outbound.includes(txn.type)) {
                    badgeClass = 'status-red';
                  } else if (txn.type === 'ADJUSTMENT') {
                    badgeClass = 'status-orange';
                  }

                  return (
                    <tr key={txn.id}>
                      <td style={{ fontFamily: 'var(--font-mono)', fontSize: '0.75rem' }}>{txn.id}</td>
                      <td>{txn.date}</td>
                      <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>{txn.sku}</td>
                      <td style={{ fontWeight: 600 }}>{txn.itemName}</td>
                      <td>
                        <span className={`badge ${badgeClass}`}>
                          <span className="badge-dot-indicator"></span>
                          {txn.type}
                        </span>
                      </td>
                      <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>
                        {txn.quantity.toLocaleString('en-IN')} {txn.unit}
                      </td>
                      <td style={{ fontFamily: 'var(--font-mono)', fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                        {txn.referenceId && txn.referenceType && ['purchase','sale','production','blending','grinding'].includes(txn.referenceType) ? <button className="btn-icon-only" style={{width:'auto',padding:'0 6px',fontFamily:'var(--font-mono)',fontSize:'0.75rem'}} onClick={() => navigateToRecord(txn.referenceType === 'sale' ? 'sales' : txn.referenceType as any, txn.referenceId!)} title="Open source record">{txn.referenceId}</button> : (txn.referenceId || 'N/A')}
                        {txn.referenceType ? ` (${txn.referenceType})` : ''}
                      </td>
                      <td>{txn.operator}</td>
                      <td style={{ color: 'var(--text-secondary)', fontSize: '0.8rem' }}>{txn.notes || '—'}</td>
                    </tr>
                  );
                })}
                {transactions.length === 0 && (
                  <tr>
                    <td colSpan={9} style={{ textAlign: 'center', padding: 'var(--space-6)', color: 'var(--text-secondary)' }}>
                      No transaction history found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* ============================================================
       * MODAL DIALOGS (PORTAL-LIKE GLASS OVERLAYS)
       * ============================================================ */}
      
      {/* 1. STOCK INWARD MODAL */}
      {isInwardModalOpen && (
        <div style={modalOverlayStyle}>
          <div style={modalContainerStyle}>
            <div style={modalHeaderStyle}>
              <h3 style={{ margin: 0 }}>Stock Inward Receipt</h3>
              <button onClick={() => setIsInwardModalOpen(false)} style={modalCloseBtnStyle}>&times;</button>
            </div>
            <form onSubmit={handleInwardSubmit} style={modalFormStyle}>
              {formError && (
                <div style={{
                  backgroundColor: 'rgba(234, 67, 53, 0.12)',
                  border: '1px solid rgba(234, 67, 53, 0.35)',
                  color: '#ea4335',
                  padding: '10px 12px',
                  borderRadius: 'var(--radius-md)',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                }}>
                  {formError}
                </div>
              )}
              <div style={formGroupStyle}>
                <label style={labelStyle}>Select SKU / Product *</label>
                <select 
                  className="select-dropdown" 
                  value={inwardSku} 
                  onChange={(e) => setInwardSku(e.target.value)} 
                  required
                  style={{ width: '100%', height: '40px' }}
                >
                  <option value="">-- Choose Item --</option>
                  {inventory.map(item => (
                    <option key={item.sku} value={item.sku}>
                      {item.sku} — {item.name} ({item.ownership})
                    </option>
                  ))}
                </select>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-4)' }}>
                <div style={formGroupStyle}>
                  <label style={labelStyle}>Quantity to Add *</label>
                  <input 
                    type="number" 
                    step="any"
                    value={inwardQty} 
                    onChange={(e) => setInwardQty(e.target.value)} 
                    required 
                    placeholder="e.g. 50"
                    style={inputStyle}
                  />
                </div>
                <div style={formGroupStyle}>
                  <label style={labelStyle}>Ref Invoice / Job ID</label>
                  <input 
                    type="text" 
                    value={inwardRef} 
                    onChange={(e) => setInwardRef(e.target.value)} 
                    placeholder="e.g. BILL-902"
                    style={inputStyle}
                  />
                </div>
              </div>
              <div style={formGroupStyle}>
                <label style={labelStyle}>Authorized Operator *</label>
                <input 
                  type="text" 
                  value={inwardOperator} 
                  onChange={(e) => setInwardOperator(e.target.value)} 
                  required 
                  style={inputStyle}
                />
              </div>
              <div style={formGroupStyle}>
                <label style={labelStyle}>Audit Notes</label>
                <textarea 
                  value={inwardNotes} 
                  onChange={(e) => setInwardNotes(e.target.value)} 
                  placeholder="Additional context on source, moisture testing, or packing bags..."
                  style={{ ...inputStyle, height: '60px', resize: 'none', padding: '8px' }}
                />
              </div>
              <div style={modalFooterStyle}>
                <button type="button" className="btn-action-secondary" onClick={() => setIsInwardModalOpen(false)}>Cancel</button>
                <button type="submit" className="btn-action-primary">Add to Inventory</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 2. STOCK OUTWARD / ADJUSTMENT MODAL */}
      {isOutwardModalOpen && (
        <div style={modalOverlayStyle}>
          <div style={modalContainerStyle}>
            <div style={modalHeaderStyle}>
              <h3 style={{ margin: 0 }}>Stock Outward or Adjustment</h3>
              <button onClick={() => setIsOutwardModalOpen(false)} style={modalCloseBtnStyle}>&times;</button>
            </div>
            <form onSubmit={handleOutwardSubmit} style={modalFormStyle}>
              {formError && (
                <div style={{
                  backgroundColor: 'rgba(234, 67, 53, 0.12)',
                  border: '1px solid rgba(234, 67, 53, 0.35)',
                  color: '#ea4335',
                  padding: '10px 12px',
                  borderRadius: 'var(--radius-md)',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                }}>
                  {formError}
                </div>
              )}
              <div style={formGroupStyle}>
                <label style={labelStyle}>Select SKU / Product *</label>
                <select 
                  className="select-dropdown" 
                  value={outwardSku} 
                  onChange={(e) => setOutwardSku(e.target.value)} 
                  required
                  style={{ width: '100%', height: '40px' }}
                >
                  <option value="">-- Choose Item --</option>
                  {inventory.map(item => (
                    <option key={item.sku} value={item.sku}>
                      {item.sku} — {item.name} (Stock: {item.stock} {item.unit})
                    </option>
                  ))}
                </select>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-4)' }}>
                <div style={formGroupStyle}>
                  <label style={labelStyle}>Quantity to Deduct *</label>
                  <input 
                    type="number" 
                    step="any"
                    value={outwardQty} 
                    onChange={(e) => setOutwardQty(e.target.value)} 
                    required 
                    placeholder="e.g. 25"
                    style={inputStyle}
                  />
                </div>
                <div style={formGroupStyle}>
                  <label style={labelStyle}>Action Category *</label>
                  <select 
                    className="select-dropdown" 
                    value={outwardType} 
                    onChange={(e) => setOutwardType(e.target.value as 'MANUAL_OUT' | 'ADJUSTMENT')}
                    style={{ width: '100%', height: '40px' }}
                  >
                    <option value="MANUAL_OUT">Manual Out (damage / issue)</option>
                    <option value="ADJUSTMENT">Adjustment (variance / wastage)</option>
                  </select>
                </div>
              </div>
              <div style={formGroupStyle}>
                <label style={labelStyle}>Authorized Operator *</label>
                <input 
                  type="text" 
                  value={outwardOperator} 
                  onChange={(e) => setOutwardOperator(e.target.value)} 
                  required 
                  style={inputStyle}
                />
              </div>
              <div style={formGroupStyle}>
                <label style={labelStyle}>Reason / Notes *</label>
                <textarea 
                  value={outwardNotes} 
                  onChange={(e) => setOutwardNotes(e.target.value)} 
                  required
                  placeholder="Mandatory reason for audit trail (e.g., Grinding spills, packaging tear, manual physical stock count sync)..."
                  style={{ ...inputStyle, height: '60px', resize: 'none', padding: '8px' }}
                />
              </div>
              <div style={modalFooterStyle}>
                <button type="button" className="btn-action-secondary" onClick={() => setIsOutwardModalOpen(false)}>Cancel</button>
                <button type="submit" className="btn-action-primary" style={{ backgroundColor: 'var(--brand-secondary)' }}>Log Adjustment</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 3. ADD NEW SKU MODAL */}
      {isAddSkuOpen && (
        <div style={modalOverlayStyle}>
          <div style={{ ...modalContainerStyle, width: '480px' }}>
            <div style={modalHeaderStyle}>
              <h3 style={{ margin: 0 }}>Register New Inventory SKU</h3>
              <button onClick={() => setIsAddSkuOpen(false)} style={modalCloseBtnStyle}>&times;</button>
            </div>
            <form onSubmit={handleAddSkuSubmit} style={modalFormStyle}>
              {formError && (
                <div role="alert" style={{
                  padding: '10px 12px',
                  borderRadius: '8px',
                  background: 'rgba(239, 68, 68, 0.12)',
                  border: '1px solid rgba(239, 68, 68, 0.35)',
                  color: '#fca5a5',
                  fontSize: '13px',
                  fontWeight: 600
                }}>
                  {formError}
                </div>
              )}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-3)' }}>
                <div style={formGroupStyle}>
                  <label style={labelStyle}>SKU Code *</label>
                  <input 
                    type="text" 
                    value={newSku} 
                    onChange={(e) => setNewSku(e.target.value)} 
                    required 
                    placeholder="e.g. RAW-SP-005"
                    style={inputStyle}
                  />
                </div>
                <div style={formGroupStyle}>
                  <label style={labelStyle}>Category *</label>
                  <select 
                    className="select-dropdown" 
                    value={newCategory} 
                    onChange={(e) => setNewCategory(e.target.value as any)}
                    style={{ width: '100%', height: '40px' }}
                  >
                    {activeMasterOptions('inventoryCategory').map(x=><option key={x.id} value={x.name}>{x.name}</option>)}
                  </select>
                </div>
              </div>
              
              <div style={formGroupStyle}>
                <label style={labelStyle}>Product / Asset Name *</label>
                <input 
                  type="text" 
                  value={newName} 
                  onChange={(e) => setNewName(e.target.value)} 
                  required 
                  placeholder="e.g. Byadgi Chilli Whole"
                  style={inputStyle}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 'var(--space-3)' }}>
                <div style={formGroupStyle}>
                  <label style={labelStyle}>Initial Qty</label>
                  <input 
                    type="number" 
                    value={newStock} 
                    onChange={(e) => setNewStock(e.target.value)} 
                    style={inputStyle}
                  />
                </div>
                <div style={formGroupStyle}>
                  <label style={labelStyle}>Min Stock Warning</label>
                  <input 
                    type="number" 
                    value={newMinStock} 
                    onChange={(e) => setNewMinStock(e.target.value)} 
                    style={inputStyle}
                  />
                </div>
                <div style={formGroupStyle}>
                  <label style={labelStyle}>Unit *</label>
                  <select 
                    className="select-dropdown" 
                    value={newUnit} 
                    onChange={(e) => setNewUnit(e.target.value as any)}
                    style={{ width: '100%', height: '40px' }}
                  >
                    {activeMasterOptions('unit').map(x=><option key={x.id} value={x.name}>{x.name}</option>)}
                  </select>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.25fr', gap: 'var(--space-3)' }}>
                <div style={formGroupStyle}>
                  <label style={labelStyle}>Unit Cost Price (₹) *</label>
                  <input 
                    type="number" 
                    step="0.01"
                    value={newPrice} 
                    onChange={(e) => setNewPrice(e.target.value)} 
                    required 
                    style={inputStyle}
                  />
                </div>
                <div style={formGroupStyle}>
                  <label style={labelStyle}>Stock Ownership *</label>
                  <select 
                    className="select-dropdown" 
                    value={newOwnership} 
                    onChange={(e) => setNewOwnership(e.target.value as any)}
                    style={{ width: '100%', height: '40px' }}
                  >
                    <option value="DEVNOOR">DEVNOOR Owned</option>
                    <option value="Customer-Owned">Customer-Owned (Deposit)</option>
                  </select>
                </div>
              </div>

              {newOwnership === 'Customer-Owned' && (
                <div style={formGroupStyle}>
                  <label style={labelStyle}>Depositing Customer Name *</label>
                  <input 
                    type="text" 
                    value={newCustomerName} 
                    onChange={(e) => setNewCustomerName(e.target.value)} 
                    required 
                    placeholder="e.g. Akshaya Food Caterers"
                    style={inputStyle}
                  />
                </div>
              )}

              <div style={modalFooterStyle}>
                <button type="button" className="btn-action-secondary" onClick={() => setIsAddSkuOpen(false)}>Cancel</button>
                <button type="submit" className="btn-action-primary">Register SKU</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================
// MODAL STYLING CONFIG (VANILLA OBJECT INLINE STYLES)
// ============================================================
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
  zIndex: 1000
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
  overflow: 'hidden'
};

const modalHeaderStyle: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  padding: 'var(--space-4)',
  borderBottom: '1px solid var(--border-color-light)',
  backgroundColor: 'rgba(255, 255, 255, 0.02)'
};

const modalCloseBtnStyle: React.CSSProperties = {
  fontSize: '1.5rem',
  fontWeight: 400,
  lineHeight: 1,
  color: 'var(--text-secondary)',
  cursor: 'pointer',
  background: 'none',
  border: 'none'
};

const modalFormStyle: React.CSSProperties = {
  padding: 'var(--space-4)',
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--space-4)'
};

const formGroupStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--space-2)'
};

const labelStyle: React.CSSProperties = {
  fontSize: '0.75rem',
  fontWeight: 700,
  color: 'var(--text-secondary)',
  textTransform: 'uppercase',
  letterSpacing: '0.05em'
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
  width: '100%'
};

const modalFooterStyle: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'flex-end',
  gap: 'var(--space-2)',
  marginTop: 'var(--space-2)',
  paddingTop: 'var(--space-4)',
  borderTop: '1px solid var(--border-color-light)'
};
