import { createRecordId } from '../../utils/ids';
import React, { useEffect, useState } from 'react';
import { Search, Plus, FileText, Eye, CreditCard } from 'lucide-react';
import { formatINR } from '../../utils/currency';
import { useApp } from '../../context/AppContext';
import type { SalesInvoice, SalesLineItem } from '../../types';
import { useRecordNavigation } from '../../context/RecordNavigation';

export const Sales: React.FC = () => {
  const { focus, navigateToRecord } = useRecordNavigation();
  const { sales, inventory, addSalesInvoice, customers, payments, recordInvoicePayment, activeMasterOptions } = useApp();

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [formError, setFormError] = useState('');

  const [isAddInvoiceOpen, setIsAddInvoiceOpen] = useState(false);

  const [customerName, setCustomerName] = useState('');
  const [paidAmount, setPaidAmount] = useState('0');
  const [status, setStatus] = useState<SalesInvoice['status']>('Unpaid');

  // Details & Recording Payment modal states
  const [selectedInvoice, setSelectedInvoice] = useState<SalesInvoice | null>(null);
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);

  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState('');
  const [payMethod, setPayMethod] = useState('Bank Transfer');
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [payError, setPayError] = useState('');
  const [payId, setPayId] = useState('');
  const [isSubmittingPayment, setIsSubmittingPayment] = useState(false);

  // Line items — stock deducts only from these
  const [lineSku, setLineSku] = useState('');
  const [lineQty, setLineQty] = useState('');
  const [lineItems, setLineItems] = useState<SalesLineItem[]>([]);

  const openInvoiceDetails = (invoice: SalesInvoice) => {
    setSelectedInvoice(invoice);
    setIsDetailsOpen(true);
    setPayAmount('');
    setPayDate(new Date().toISOString().split('T')[0]);
    setPayMethod('Bank Transfer');
    setPayRef('');
    setPayNotes('');
    setPayError('');
    // Generate unique payment ID (idempotency key) for this payment session
    setPayId(createRecordId(`PAY-${invoice.id}`));
    setIsSubmittingPayment(false);
  };

  const handleRecordPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInvoice) return;
    setPayError('');
    setIsSubmittingPayment(true);

    const amount = parseFloat(payAmount);
    if (isNaN(amount) || amount <= 0) {
      setPayError('Please enter a valid payment amount greater than 0.');
      setIsSubmittingPayment(false);
      return;
    }

    const result = recordInvoicePayment(selectedInvoice.id, amount, {
      id: payId,
      paymentDate: payDate,
      paymentMethod: payMethod,
      referenceNumber: payRef || undefined,
      notes: payNotes || undefined,
    });

    if (!result.success) {
      setPayError(result.error || 'Failed to record payment.');
      setIsSubmittingPayment(false);
    } else {
      // Success! Reset recording fields and generate new payment ID in case they pay again
      setPayAmount('');
      setPayRef('');
      setPayNotes('');
      setPayId(createRecordId(`PAY-${selectedInvoice.id}`));
      setIsSubmittingPayment(false);
    }
  };

  // Derive active invoice directly from the sales context to show latest amounts/status
  const activeInvoice = selectedInvoice ? sales.find((s) => s.id === selectedInvoice.id) || selectedInvoice : null;

  const sellableItems = inventory.filter((i) => i.ownership === 'DEVNOOR');

  const lineItemsTotal = lineItems.reduce(
    (acc, li) => acc + li.quantity * (li.unitPrice ?? 0),
    0
  );

  const addLineItem = () => {
    setFormError('');
    const item = sellableItems.find((i) => i.sku === lineSku);
    const qty = parseFloat(lineQty);
    if (!item) {
      setFormError('Select an inventory SKU for the sale line.');
      return;
    }
    if (!Number.isFinite(qty) || qty <= 0) {
      setFormError('Enter a valid quantity greater than zero.');
      return;
    }
    setLineItems((prev) => [
      ...prev,
      {
        sku: item.sku,
        itemName: item.name,
        quantity: qty,
        unit: item.unit,
        unitPrice: item.price,
      },
    ]);
    setLineSku('');
    setLineQty('');
  };

  const removeLineItem = (index: number) => {
    setLineItems((prev) => prev.filter((_, i) => i !== index));
  };

  const handleCreateInvoice = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!customerName) {
      setFormError('Select a customer.');
      return;
    }
    if (lineItems.length === 0) {
      setFormError('Add at least one sale line item (SKU + quantity). Stock cannot be estimated from amount.');
      return;
    }

    const invId = createRecordId('INV');
    const today = new Date().toISOString().split('T')[0];
    const dueDate = new Date();
    dueDate.setDate(dueDate.getDate() + 30);

    const totalAmount = lineItemsTotal;
    const paid = parseFloat(paidAmount) || 0;

    const newInvoice: SalesInvoice = {
      id: invId,
      customerName,
      date: today,
      dueDate: dueDate.toISOString().split('T')[0],
      totalAmount,
      paidAmount: paid,
      status,
      lineItems: [...lineItems],
    };

    const result = addSalesInvoice(newInvoice);
    if (!result.success) {
      setFormError(result.error || 'Sale rejected due to insufficient stock.');
      return;
    }

    setIsAddInvoiceOpen(false);
    setLineItems([]);
    setPaidAmount('0');
    setFormError('');
  };

  useEffect(() => { if (focus?.module === 'sales') { const inv=sales.find(x=>x.id===focus.recordId); if(inv){setSearchTerm(inv.id);setSelectedInvoice(inv);} } }, [focus?.nonce, sales]);

  const filteredInvoices = sales.filter((inv) => {
    const matchesSearch =
      inv.customerName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      inv.id.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesStatus = statusFilter === 'All' || inv.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const getStatusBadge = (st: SalesInvoice['status']) => {
    switch (st) {
      case 'Paid':
        return (
          <span className="badge status-green">
            <span className="badge-dot-indicator"></span>
            Paid
          </span>
        );
      case 'Partial':
        return (
          <span className="badge status-orange">
            <span className="badge-dot-indicator"></span>
            Partial
          </span>
        );
      case 'Unpaid':
        return (
          <span className="badge status-blue">
            <span className="badge-dot-indicator"></span>
            Open
          </span>
        );
      case 'Overdue':
        return (
          <span className="badge status-red">
            <span className="badge-dot-indicator"></span>
            Overdue
          </span>
        );
    }
  };

  const totalSales = sales.reduce((acc, curr) => acc + curr.totalAmount, 0);
  const totalReceived = sales.reduce((acc, curr) => acc + curr.paidAmount, 0);
  const pendingCollection = totalSales - totalReceived;

  return (
    <div className="view-container">
      <div className="view-header-row">
        <div>
          <h2 className="view-title-text">Sales Invoices</h2>
          <p className="view-desc-text">Generate client invoices for finished spices, track payment status, and review receivables ledger.</p>
        </div>
        <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
          <button
            className="btn-action-primary"
            onClick={() => {
              setFormError('');
              setLineItems([]);
              setCustomerName(customers[0]?.companyName || '');
              setIsAddInvoiceOpen(true);
            }}
          >
            <Plus size={14} />
            <span>Create Invoice</span>
          </button>
        </div>
      </div>

      <div className="kpi-grid">
        <div className="kpi-card" style={{ padding: 'var(--space-3) var(--space-4)' }}>
          <span className="kpi-title" style={{ fontSize: '0.7rem' }}>Total Invoiced (All-Time)</span>
          <span className="kpi-value" style={{ fontSize: '1.25rem' }}>
            {formatINR(totalSales)}
          </span>
        </div>
        <div className="kpi-card" style={{ padding: 'var(--space-3) var(--space-4)' }}>
          <span className="kpi-title" style={{ fontSize: '0.7rem' }}>Collected Funds</span>
          <span className="kpi-value" style={{ fontSize: '1.25rem', color: '#0ebb6c' }}>
            {formatINR(totalReceived)}
          </span>
        </div>
        <div className="kpi-card" style={{ padding: 'var(--space-3) var(--space-4)' }}>
          <span className="kpi-title" style={{ fontSize: '0.7rem' }}>Outstanding Accounts</span>
          <span className="kpi-value" style={{ fontSize: '1.25rem', color: pendingCollection > 0 ? '#ff9900' : 'var(--text-primary)' }}>
            {formatINR(pendingCollection)}
          </span>
        </div>
      </div>

      <div className="filter-strip">
        <div className="filter-left">
          <div className="search-field">
            <Search size={16} style={{ color: 'var(--text-tertiary)' }} />
            <input
              type="text"
              placeholder="Search Customer or Invoice ID..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
          <select
            className="select-dropdown"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="All">All Invoices</option>
            <option value="Paid">Paid</option>
            <option value="Partial">Partial</option>
            <option value="Unpaid">Open</option>
            <option value="Overdue">Overdue</option>
          </select>
        </div>
      </div>

      <div className="data-grid-panel">
        <table className="base-table">
          <thead>
            <tr>
              <th>Invoice ID</th>
              <th>Customer Client</th>
              <th>Issue Date</th>
              <th>Due Date</th>
              <th>Total Amount</th>
              <th>Paid Amount</th>
              <th>Balance Due</th>
              <th>Status</th>
              <th style={{ width: '40px' }}></th>
            </tr>
          </thead>
          <tbody>
            {filteredInvoices.map((inv) => {
              const balance = inv.totalAmount - inv.paidAmount;
              const lines = inv.lineItems ?? [];
              return (
                <tr key={inv.id}>
                  <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>{inv.id}</td>
                  <td style={{ fontWeight: 600 }}>
                    <div>
                      <span>{inv.customerName}</span>
                      {inv.grindingJobId && (
                        <div style={{ fontSize: '0.75rem', color: '#a855f7', fontWeight: 500, marginTop: '2px' }}>
                          Grinding Service: {inv.serviceDescription} ({inv.grindingQuantity} kg @ {formatINR(inv.ratePerKg || 0, 0)}/kg) for Job <button className="btn-action-secondary" onClick={() => navigateToRecord('grinding', inv.grindingJobId!)}>{inv.grindingJobId}</button>
                        </div>
                      )}
                      {lines.length > 0 && (
                        <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                          {lines.map((li) => `${li.sku} × ${li.quantity} ${li.unit}`).join(' · ')}
                        </div>
                      )}
                    </div>
                  </td>
                  <td>{inv.date}</td>
                  <td>{inv.dueDate}</td>
                  <td style={{ fontFamily: 'var(--font-mono)' }}>{formatINR(inv.totalAmount)}</td>
                  <td style={{ fontFamily: 'var(--font-mono)' }}>{formatINR(inv.paidAmount)}</td>
                  <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 600, color: balance > 0 ? 'var(--text-secondary)' : '#0ebb6c' }}>
                    {formatINR(balance)}
                  </td>
                  <td>{getStatusBadge(inv.status)}</td>
                  <td style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                    <button
                      className="btn-icon-only"
                      style={{ border: 'none', background: 'none' }}
                      title="View Details & History"
                      onClick={() => openInvoiceDetails(inv)}
                    >
                      <Eye size={16} />
                    </button>
                    {balance > 0 && (
                      <button
                        className="btn-icon-only"
                        style={{ border: 'none', background: 'none', color: '#ff9900' }}
                        title="Record Payment"
                        onClick={() => openInvoiceDetails(inv)}
                      >
                        <CreditCard size={16} />
                      </button>
                    )}
                    <button className="btn-icon-only" style={{ border: 'none', background: 'none' }} title="Print Invoice Statement">
                      <FileText size={16} />
                    </button>
                  </td>
                </tr>
              );
            })}
            {filteredInvoices.length === 0 && (
              <tr>
                <td colSpan={9} style={{ textAlign: 'center', padding: 'var(--space-6)', color: 'var(--text-secondary)' }}>
                  No invoices found matching criteria.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {isAddInvoiceOpen && (
        <div style={modalOverlayStyle}>
          <div style={{ ...modalContainerStyle, width: '520px' }}>
            <div style={modalHeaderStyle}>
              <h3 style={{ margin: 0 }}>Create Sales Invoice</h3>
              <button onClick={() => setIsAddInvoiceOpen(false)} style={modalCloseBtnStyle}>&times;</button>
            </div>
            <form onSubmit={handleCreateInvoice} style={modalFormStyle}>
              {formError && (
                <div style={errorBannerStyle}>{formError}</div>
              )}

              <div style={formGroupStyle}>
                <label style={labelStyle}>Customer Client *</label>
                <select
                  className="select-dropdown"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  style={{ width: '100%', height: '40px' }}
                  required
                >
                  <option value="">-- Select Customer --</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.companyName}>{c.companyName}</option>
                  ))}
                </select>
              </div>

              <div style={{ border: '1px solid var(--border-color-light)', borderRadius: 'var(--radius-md)', padding: 'var(--space-3)' }}>
                <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', display: 'block', marginBottom: '8px' }}>
                  Sale Line Items (exact SKU &amp; qty — stock deduction source)
                </span>
                <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 0.7fr auto', gap: '8px', marginBottom: '8px' }}>
                  <select
                    className="select-dropdown"
                    value={lineSku}
                    onChange={(e) => setLineSku(e.target.value)}
                    style={{ width: '100%', height: '36px' }}
                  >
                    <option value="">-- SKU --</option>
                    {sellableItems.map((item) => (
                      <option key={item.sku} value={item.sku}>
                        {item.sku} — {item.name} (avail {item.stock} {item.unit})
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={lineQty}
                    onChange={(e) => setLineQty(e.target.value)}
                    placeholder="Qty"
                    style={{ ...inputStyle, height: '36px' }}
                  />
                  <button type="button" className="btn-action-secondary" onClick={addLineItem} style={{ height: '36px' }}>
                    Add
                  </button>
                </div>
                {lineItems.length === 0 ? (
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>No lines yet. Add SKU + quantity before saving.</div>
                ) : (
                  <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '0.8rem' }}>
                    {lineItems.map((li, idx) => (
                      <li key={`${li.sku}-${idx}`} style={{ marginBottom: '4px' }}>
                        <strong>{li.sku}</strong> — {li.itemName}: {li.quantity} {li.unit}
                        {' '}
                        <button type="button" onClick={() => removeLineItem(idx)} style={{ border: 'none', background: 'none', color: '#ea4335', cursor: 'pointer', fontSize: '0.75rem' }}>
                          remove
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <div style={{ marginTop: '8px', fontWeight: 600, fontFamily: 'var(--font-mono)' }}>
                  Invoice Total: {formatINR(lineItemsTotal)}
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-3)' }}>
                <div style={formGroupStyle}>
                  <label style={labelStyle}>Amount Paid (₹)</label>
                  <input
                    type="number"
                    value={paidAmount}
                    onChange={(e) => setPaidAmount(e.target.value)}
                    style={inputStyle}
                  />
                </div>
                <div style={formGroupStyle}>
                  <label style={labelStyle}>Payment Status *</label>
                  <select
                    className="select-dropdown"
                    value={status}
                    onChange={(e) => setStatus(e.target.value as SalesInvoice['status'])}
                    style={{ width: '100%', height: '40px' }}
                  >
                    <option value="Paid">Settled (Fully Paid)</option>
                    <option value="Partial">Partial payment</option>
                    <option value="Unpaid">Open (Unpaid)</option>
                  </select>
                </div>
              </div>

              <div style={modalFooterStyle}>
                <button type="button" className="btn-action-secondary" onClick={() => setIsAddInvoiceOpen(false)}>Cancel</button>
                <button type="submit" className="btn-action-primary">Generate Invoice</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {isDetailsOpen && activeInvoice && (
        <div style={modalOverlayStyle}>
          <div style={{ ...modalContainerStyle, width: '600px', maxHeight: '90vh' }}>
            <div style={modalHeaderStyle}>
              <h3 style={{ margin: 0 }}>Invoice Details — {activeInvoice.id}</h3>
              <button onClick={() => setIsDetailsOpen(false)} style={modalCloseBtnStyle}>&times;</button>
            </div>
            
            <div style={{ ...modalFormStyle, gap: 'var(--space-4)' }}>
              {/* Top Summary Row */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-4)', borderBottom: '1px solid var(--border-color-light)', paddingBottom: 'var(--space-4)' }}>
                <div>
                  <span style={labelStyle}>Customer Client</span>
                  <div style={{ fontSize: '1rem', fontWeight: 600, marginTop: '4px' }}>{activeInvoice.customerName}</div>
                </div>
                <div>
                  <span style={labelStyle}>Payment Status</span>
                  <div style={{ marginTop: '4px' }}>{getStatusBadge(activeInvoice.status)}</div>
                </div>
                <div>
                  <span style={labelStyle}>Issue Date</span>
                  <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginTop: '4px' }}>{activeInvoice.date}</div>
                </div>
                <div>
                  <span style={labelStyle}>Due Date</span>
                  <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginTop: '4px' }}>{activeInvoice.dueDate}</div>
                </div>
              </div>

              {/* Items & Services */}
              <div>
                <span style={labelStyle}>Invoiced Items / Services</span>
                <div style={{ backgroundColor: 'rgba(255,255,255,0.02)', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-md)', padding: 'var(--space-3)', marginTop: '8px' }}>
                  {activeInvoice.grindingJobId ? (
                    <div style={{ fontSize: '0.85rem' }}>
                      <strong>Grinding Service Fee (Job <button className="btn-action-secondary" onClick={() => navigateToRecord('grinding', activeInvoice.grindingJobId!)}>{activeInvoice.grindingJobId}</button>)</strong>
                      <div style={{ color: 'var(--text-secondary)', marginTop: '4px' }}>
                        {activeInvoice.serviceDescription}
                      </div>
                      <div style={{ color: 'var(--text-secondary)', marginTop: '2px', fontFamily: 'var(--font-mono)' }}>
                        {activeInvoice.grindingQuantity} kg @ {formatINR(activeInvoice.ratePerKg || 0, 0)}/kg
                      </div>
                    </div>
                  ) : (
                    <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '0.85rem' }}>
                      {activeInvoice.lineItems?.map((li, idx) => (
                        <li key={idx} style={{ marginBottom: '4px' }}>
                          <strong>{li.sku}</strong> — {li.itemName}: {li.quantity} {li.unit} @ {formatINR(li.unitPrice || 0)}/unit
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              {/* Financial Calculations */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 'var(--space-3)', backgroundColor: 'rgba(255,255,255,0.01)', border: '1px solid var(--border-color-light)', borderRadius: 'var(--radius-md)', padding: 'var(--space-3)' }}>
                <div style={{ textAlign: 'center' }}>
                  <span style={{ ...labelStyle, fontSize: '0.65rem' }}>Total Amount</span>
                  <div style={{ fontSize: '1.1rem', fontWeight: 700, marginTop: '4px', fontFamily: 'var(--font-mono)' }}>
                    {formatINR(activeInvoice.totalAmount)}
                  </div>
                </div>
                <div style={{ textAlign: 'center' }}>
                  <span style={{ ...labelStyle, fontSize: '0.65rem' }}>Paid Amount</span>
                  <div style={{ fontSize: '1.1rem', fontWeight: 700, marginTop: '4px', color: '#0ebb6c', fontFamily: 'var(--font-mono)' }}>
                    {formatINR(activeInvoice.paidAmount)}
                  </div>
                </div>
                <div style={{ textAlign: 'center' }}>
                  <span style={{ ...labelStyle, fontSize: '0.65rem' }}>Balance Due</span>
                  <div style={{ fontSize: '1.1rem', fontWeight: 700, marginTop: '4px', color: (activeInvoice.totalAmount - activeInvoice.paidAmount) > 0 ? '#ff9900' : '#0ebb6c', fontFamily: 'var(--font-mono)' }}>
                    {formatINR(activeInvoice.totalAmount - activeInvoice.paidAmount)}
                  </div>
                </div>
              </div>

              {/* Payment Ledger / History */}
              <div>
                <span style={labelStyle}>Payment Ledger History</span>
                <div style={{ marginTop: '8px' }}>
                  {payments.filter((p) => p.invoiceId === activeInvoice.id).length === 0 ? (
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-tertiary)', padding: 'var(--space-2) 0' }}>
                      No payment records found for this invoice.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '160px', overflowY: 'auto' }}>
                      {payments
                        .filter((p) => p.invoiceId === activeInvoice.id)
                        .map((p) => (
                          <div key={p.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.02)', border: '1px solid var(--border-color-light)', borderRadius: 'var(--radius-sm)', padding: '8px 12px', fontSize: '0.8rem' }}>
                            <div>
                              <div style={{ fontWeight: 600 }}>{p.paymentMethod}</div>
                              <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                                Date: {p.paymentDate} {p.referenceNumber && `· Ref: ${p.referenceNumber}`}
                              </div>
                              {p.notes && (
                                <div style={{ fontSize: '0.7rem', color: 'var(--text-tertiary)', fontStyle: 'italic', marginTop: '2px' }}>
                                  Note: {p.notes}
                                </div>
                              )}
                            </div>
                            <div style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, color: '#0ebb6c' }}>
                              +{formatINR(p.amount)}
                            </div>
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Record Payment Section (Only if balance > 0) */}
              {(activeInvoice.totalAmount - activeInvoice.paidAmount) > 0 && (
                <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: 'var(--space-4)', marginTop: 'var(--space-2)' }}>
                  <span style={{ ...labelStyle, color: 'var(--brand-primary)' }}>Record Payment Action</span>
                  <form onSubmit={handleRecordPayment} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)', marginTop: '12px' }}>
                    {payError && <div style={errorBannerStyle}>{payError}</div>}
                    
                    <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: '12px' }}>
                      <div style={formGroupStyle}>
                        <label style={{ ...labelStyle, fontSize: '0.65rem' }}>Payment Amount (₹) *</label>
                        <input
                          type="number"
                          step="any"
                          min="0.01"
                          max={(activeInvoice.totalAmount - activeInvoice.paidAmount).toString()}
                          value={payAmount}
                          onChange={(e) => setPayAmount(e.target.value)}
                          placeholder={`Max ${formatINR(activeInvoice.totalAmount - activeInvoice.paidAmount)}`}
                          style={{ ...inputStyle, height: '36px' }}
                          required
                        />
                      </div>
                      <div style={formGroupStyle}>
                        <label style={{ ...labelStyle, fontSize: '0.65rem' }}>Payment Date *</label>
                        <input
                          type="date"
                          value={payDate}
                          onChange={(e) => setPayDate(e.target.value)}
                          style={{ ...inputStyle, height: '36px' }}
                          required
                        />
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: '12px' }}>
                      <div style={formGroupStyle}>
                        <label style={{ ...labelStyle, fontSize: '0.65rem' }}>Payment Method *</label>
                        <select
                          className="select-dropdown"
                          value={payMethod}
                          onChange={(e) => setPayMethod(e.target.value)}
                          style={{ width: '100%', height: '36px' }}
                        >
                          {activeMasterOptions('paymentMethod').map(x=><option key={x.id} value={x.name}>{x.name}</option>)}
                        </select>
                      </div>
                      <div style={formGroupStyle}>
                        <label style={{ ...labelStyle, fontSize: '0.65rem' }}>Reference / Transaction Number</label>
                        <input
                          type="text"
                          value={payRef}
                          onChange={(e) => setPayRef(e.target.value)}
                          placeholder="e.g. TXN1029384"
                          style={{ ...inputStyle, height: '36px' }}
                        />
                      </div>
                    </div>

                    <div style={formGroupStyle}>
                      <label style={{ ...labelStyle, fontSize: '0.65rem' }}>Notes / Remarks</label>
                      <input
                        type="text"
                        value={payNotes}
                        onChange={(e) => setPayNotes(e.target.value)}
                        placeholder="Optional remarks"
                        style={{ ...inputStyle, height: '36px' }}
                      />
                    </div>

                    <button
                      type="submit"
                      className="btn-action-primary"
                      style={{ height: '38px', marginTop: '4px', width: '100%', justifyContent: 'center' }}
                      disabled={isSubmittingPayment}
                    >
                      {isSubmittingPayment ? 'Processing payment...' : 'Submit Payment'}
                    </button>
                  </form>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const errorBannerStyle: React.CSSProperties = {
  backgroundColor: 'rgba(234, 67, 53, 0.12)',
  border: '1px solid rgba(234, 67, 53, 0.35)',
  color: '#ea4335',
  padding: '10px 12px',
  borderRadius: 'var(--radius-md)',
  fontSize: '0.8rem',
  fontWeight: 600,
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
  gap: 'var(--space-4)',
  maxHeight: '85vh',
  overflowY: 'auto'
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
