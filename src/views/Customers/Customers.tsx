import { createRecordId } from '../../utils/ids';
import React, { useEffect, useState } from 'react';
import { Search, Plus, Mail, ExternalLink } from 'lucide-react';
import { formatINR } from '../../utils/currency';
import { useApp } from '../../context/AppContext';
import type { Customer } from '../../types';
import { useRecordNavigation } from '../../context/RecordNavigation';
import { useUX } from '../../components/UX/UXProvider';

export const Customers: React.FC = () => {
  const { focus } = useRecordNavigation();
  const { customers, addCustomer, sales } = useApp();
  const { notify } = useUX();
  const [searchTerm, setSearchTerm] = useState('');

  // Modal State
  const [isAddOpen, setIsAddOpen] = useState(false);

  // Form State
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [volume, setVolume] = useState('0');
  const [balance, setBalance] = useState('0');
  const [status, setStatus] = useState<Customer['status']>('Active');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !contact) return;

    const custId = createRecordId('CLI');
    const newCust: Customer = {
      id: custId,
      companyName: name,
      contactPerson: contact,
      email: email || `${contact.toLowerCase().replace(' ', '.')}@${name.toLowerCase().replace(/[^a-z0-9]/g, '')}.com`,
      phone: phone || '+91 99000 12345',
      totalOrderVolume: parseFloat(volume) || 0,
      outstandingBalance: parseFloat(balance) || 0,
      status: status
    };

    const result = await addCustomer(newCust);
    if (!result.success) { notify(result.error || 'Customer could not be created.', 'error'); return; }
    setIsAddOpen(false);

    // Reset Form
    setName('');
    setContact('');
    setEmail('');
    setPhone('');
    setVolume('0');
    setBalance('0');
  };

  useEffect(()=>{if(focus?.module==='customers')setSearchTerm(focus.recordId)},[focus?.nonce]);

  const filteredCustomers = customers.filter(cust => {
    return cust.companyName.toLowerCase().includes(searchTerm.toLowerCase()) || 
           cust.contactPerson.toLowerCase().includes(searchTerm.toLowerCase()) ||
           cust.id.toLowerCase().includes(searchTerm.toLowerCase());
  });

  const getStatusBadge = (status: Customer['status']) => {
    switch(status) {
      case 'Active':
        return (
          <span className="badge status-green">
            <span className="badge-dot-indicator"></span>
            Active
          </span>
        );
      case 'Inactive':
        return (
          <span className="badge status-gray">
            <span className="badge-dot-indicator"></span>
            Inactive
          </span>
        );
      case 'Suspended':
        return (
          <span className="badge status-red">
            <span className="badge-dot-indicator"></span>
            Hold
          </span>
        );
    }
  };

  const totalSalesVolume = sales.reduce((acc, curr) => acc + curr.totalAmount, 0);
  const totalReceivables = sales.reduce((acc, curr) => acc + (curr.balanceDue ?? (curr.totalAmount - curr.paidAmount)), 0);

  return (
    <div className="view-container">
      {/* Header Row */}
      <div className="view-header-row">
        <div>
          <h2 className="view-title-text">Customer Registry</h2>
          <p className="view-desc-text">Manage spice retail clients, catering contracts, and client account receivables ledger.</p>
        </div>
        <div>
          <button className="btn-action-primary" onClick={() => setIsAddOpen(true)}>
            <Plus size={16} />
            <span>Add Client Customer</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="kpi-grid">
        <div className="kpi-card" style={{ padding: 'var(--space-3) var(--space-4)' }}>
          <span className="kpi-title" style={{ fontSize: '0.7rem' }}>Total Active Clients</span>
          <span className="kpi-value" style={{ fontSize: '1.25rem' }}>
            {customers.filter(c => c.status === 'Active').length} Companies
          </span>
        </div>
        <div className="kpi-card" style={{ padding: 'var(--space-3) var(--space-4)' }}>
          <span className="kpi-title" style={{ fontSize: '0.7rem' }}>Total Sales Volume</span>
          <span className="kpi-value" style={{ fontSize: '1.25rem' }}>
            {formatINR(totalSalesVolume)}
          </span>
        </div>
        <div className="kpi-card" style={{ padding: 'var(--space-3) var(--space-4)' }}>
          <span className="kpi-title" style={{ fontSize: '0.7rem' }}>Accounts Receivables</span>
          <span className="kpi-value" style={{ fontSize: '1.25rem', color: totalReceivables > 0 ? '#ff9900' : 'var(--text-primary)' }}>
            {formatINR(totalReceivables)}
          </span>
        </div>
      </div>

      {/* Filter Row */}
      <div className="filter-strip">
        <div className="filter-left">
          <div className="search-field">
            <Search size={16} style={{ color: 'var(--text-tertiary)' }} />
            <input 
              type="text" 
              placeholder="Search company, contact person..." 
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
        </div>
      </div>

      {/* Customers Data Table */}
      <div className="data-grid-panel">
        <table className="base-table">
          <thead>
            <tr>
              <th>Client ID</th>
              <th>Customer Company Name</th>
              <th>Primary Contact</th>
              <th>Email Address</th>
              <th>Phone Connection</th>
              <th>Total Invoiced</th>
              <th>Total Paid</th>
              <th>Outstanding Balance</th>
              <th>Account Status</th>
              <th style={{ width: '40px' }}></th>
            </tr>
          </thead>
          <tbody>
            {filteredCustomers.map(cust => {
              const customerInvoices = sales.filter((inv) => inv.customerName === cust.companyName);
              const totalInvoiced = customerInvoices.reduce((sum, inv) => sum + inv.totalAmount, 0);
              const totalPaid = customerInvoices.reduce((sum, inv) => sum + inv.paidAmount, 0);
              const derivedOutstanding = customerInvoices.reduce((sum, inv) => sum + (inv.balanceDue ?? (inv.totalAmount - inv.paidAmount)), 0);

              return (
                <tr key={cust.id}>
                  <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>{cust.id}</td>
                  <td style={{ fontWeight: 600 }}>{cust.companyName}</td>
                  <td>{cust.contactPerson}</td>
                  <td>
                    <a href={`mailto:${cust.email}`} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                      <Mail size={12} />
                      <span>{cust.email}</span>
                    </a>
                  </td>
                  <td style={{ color: 'var(--text-secondary)' }}>{cust.phone}</td>
                  <td style={{ fontFamily: 'var(--font-mono)' }}>{formatINR(totalInvoiced)}</td>
                  <td style={{ fontFamily: 'var(--font-mono)', color: '#0ebb6c' }}>{formatINR(totalPaid)}</td>
                  <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 600, color: derivedOutstanding > 0 ? '#ff9900' : 'var(--text-secondary)' }}>
                    {formatINR(derivedOutstanding)}
                  </td>
                  <td>{getStatusBadge(cust.status)}</td>
                  <td>
                    <button className="btn-icon-only" style={{ border: 'none', background: 'none' }} title="Show Client Profile">
                      <ExternalLink size={16} />
                    </button>
                  </td>
                </tr>
              );
            })}
            {filteredCustomers.length === 0 && (
              <tr>
                <td colSpan={9} style={{ textAlign: 'center', padding: 'var(--space-6)', color: 'var(--text-secondary)' }}>
                  No customer directories matched the filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* ADD CUSTOMER MODAL */}
      {isAddOpen && (
        <div style={modalOverlayStyle}>
          <div style={modalContainerStyle}>
            <div style={modalHeaderStyle}>
              <h3 style={{ margin: 0 }}>Add New Customer</h3>
              <button onClick={() => setIsAddOpen(false)} style={modalCloseBtnStyle}>&times;</button>
            </div>
            <form onSubmit={handleSubmit} style={modalFormStyle}>
              <div style={formGroupStyle}>
                <label style={labelStyle}>Company / Client Name *</label>
                <input 
                  type="text" 
                  value={name} 
                  onChange={(e) => setName(e.target.value)} 
                  required 
                  placeholder="e.g., Apna Bazaar Supermarket"
                  style={inputStyle}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-3)' }}>
                <div style={formGroupStyle}>
                  <label style={labelStyle}>Primary Contact Person *</label>
                  <input 
                    type="text" 
                    value={contact} 
                    onChange={(e) => setContact(e.target.value)} 
                    required 
                    placeholder="e.g., Suresh Gupta"
                    style={inputStyle}
                  />
                </div>
                <div style={formGroupStyle}>
                  <label style={labelStyle}>Phone Number</label>
                  <input 
                    type="text" 
                    value={phone} 
                    onChange={(e) => setPhone(e.target.value)} 
                    placeholder="+91 99000 12345"
                    style={inputStyle}
                  />
                </div>
              </div>

              <div style={formGroupStyle}>
                <label style={labelStyle}>Email Address</label>
                <input 
                  type="email" 
                  value={email} 
                  onChange={(e) => setEmail(e.target.value)} 
                  placeholder="email@domain.in"
                  style={inputStyle}
                />
              </div>

              <div style={formGroupStyle}>
                <label style={labelStyle}>Contract Order Volume (₹)</label>
                <input 
                  type="number" 
                  value={volume} 
                  onChange={(e) => setVolume(e.target.value)} 
                  style={inputStyle}
                />
              </div>

              <div style={formGroupStyle}>
                <label style={labelStyle}>Account Status *</label>
                <select 
                  className="select-dropdown" 
                  value={status} 
                  onChange={(e) => setStatus(e.target.value as any)}
                  style={{ width: '100%', height: '40px' }}
                >
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                  <option value="Suspended">Suspended (Hold)</option>
                </select>
              </div>

              <div style={modalFooterStyle}>
                <button type="button" className="btn-action-secondary" onClick={() => setIsAddOpen(false)}>Cancel</button>
                <button type="submit" className="btn-action-primary">Register Client</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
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
