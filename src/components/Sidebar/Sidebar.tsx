import React from 'react';
import { 
  LayoutDashboard, 
  Package, 
  Cpu, 
  Layers, 
  DollarSign, 
  ShoppingCart, 
  Users, 
  Receipt, 
  BarChart3, 
  LogOut,
  Building2,
  History,
  Settings
} from 'lucide-react';
import './Sidebar.css';

export interface TabItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
  category: 'core' | 'operations' | 'finance' | 'relations' | 'data' | 'system';
}

interface SidebarProps {
  activeTab: string;
  setActiveTab: (tabId: string) => void;
}

export const sidebarTabs: TabItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, category: 'core' },
  
  { id: 'inventory', label: 'Inventory', icon: Package, category: 'operations' },
  { id: 'production', label: 'Production', icon: Cpu, category: 'operations' },
  { id: 'blending', label: 'Blending Batches', icon: Layers, category: 'operations' },
  { id: 'grinding', label: 'Grinding Jobs', icon: Layers, category: 'operations' },
  
  { id: 'sales', label: 'Sales Orders', icon: DollarSign, category: 'finance' },
  { id: 'purchase', label: 'Purchases', icon: ShoppingCart, category: 'finance' },
  { id: 'expenses', label: 'Expenses', icon: Receipt, category: 'finance' },
  
  { id: 'customers', label: 'Customers', icon: Users, category: 'relations' },
  { id: 'suppliers', label: 'Suppliers', icon: Building2, category: 'relations' },
  
  { id: 'reports', label: 'System Reports', icon: BarChart3, category: 'data' },
  { id: 'activity', label: 'Activity History', icon: History, category: 'data' },
  { id: 'settings', label: 'Settings', icon: Settings, category: 'system' }
];

export const Sidebar: React.FC<SidebarProps> = ({ activeTab, setActiveTab }) => {
  
  const renderGroup = (category: TabItem['category'], title: string) => {
    const items = sidebarTabs.filter(tab => tab.category === category);
    return (
      <div className="nav-group" key={category}>
        <h3 className="nav-group-title">{title}</h3>
        <ul className="nav-list">
          {items.map(tab => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <li key={tab.id}>
                <button 
                  className={`nav-item ${isActive ? 'active' : ''}`}
                  onClick={() => setActiveTab(tab.id)}
                >
                  <Icon size={18} className="nav-icon" />
                  <span className="nav-label">{tab.label}</span>
                  {isActive && <span className="active-indicator"></span>}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    );
  };

  return (
    <aside className="os-sidebar">
      <div className="sidebar-nav">
        {renderGroup('core', 'General')}
        {renderGroup('operations', 'Operations')}
        {renderGroup('finance', 'Financials')}
        {renderGroup('relations', 'Contacts & CRM')}
        {renderGroup('data', 'Analytics')}
        {renderGroup('system', 'System')}
      </div>

      <div className="sidebar-footer">
        <div className="user-profile">
          <div className="user-avatar">
            <span>NO</span>
          </div>
          <div className="user-info">
            <span className="user-name">Nooruddin Owner</span>
            <span className="user-role">Administrator</span>
          </div>
          <button className="logout-btn" aria-label="Sign Out">
            <LogOut size={16} />
          </button>
        </div>
      </div>
    </aside>
  );
};
