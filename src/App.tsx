import { useState } from 'react';
import { MainLayout } from './layouts/MainLayout';
import { sidebarTabs } from './components/Sidebar/Sidebar';
import { AppContextProvider } from './context/AppContext';
import { UXProvider } from './components/UX/UXProvider';
import { RecordNavigationProvider } from './context/RecordNavigation';

// Business module views
import { Dashboard } from './views/Dashboard/Dashboard';
import { Inventory } from './views/Inventory/Inventory';
import { Production } from './views/Production/Production';
import { Blending } from './views/Blending/Blending';
import { Grinding } from './views/Grinding/Grinding';
import { Sales } from './views/Sales/Sales';
import { Purchase } from './views/Purchase/Purchase';
import { Expenses } from './views/Expenses/Expenses';
import { Customers } from './views/Customers/Customers';
import { Suppliers } from './views/Suppliers/Suppliers';
import { Reports } from './views/Reports/Reports';
import { Activity } from './views/Activity/Activity';
import { Settings } from './views/Settings/Settings';
import { useAuth } from './context/AuthContext';
import { Login } from './views/Auth/Login';

function renderView(activeTab: string) {
  switch (activeTab) {
    case 'dashboard':   return <Dashboard />;
    case 'inventory':   return <Inventory />;
    case 'production':  return <Production />;
    case 'blending':    return <Blending />;
    case 'grinding':    return <Grinding />;
    case 'sales':       return <Sales />;
    case 'purchase':    return <Purchase />;
    case 'expenses':    return <Expenses />;
    case 'customers':   return <Customers />;
    case 'suppliers':   return <Suppliers />;
    case 'reports':     return <Reports />;
    case 'activity':    return <Activity />;
    case 'settings':    return <Settings />;
    default:            return <Dashboard />;
  }
}

function App() {
  const auth = useAuth();
  const [activeTab, setActiveTab] = useState('dashboard');

  const activeTabLabel =
    sidebarTabs.find((t) => t.id === activeTab)?.label ?? 'Dashboard';

  if (auth.loading) return <div className="auth-shell"><section className="auth-card"><b>DEVNOOR OS</b><p>VERIFYING SESSION…</p></section></div>;
  if (auth.isCloud && !auth.session) return <Login />;

  return (
    <AppContextProvider>
      <UXProvider>
      <RecordNavigationProvider setActiveTab={setActiveTab}>
      <MainLayout
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        activeTabLabel={activeTabLabel}
      >
        {renderView(activeTab)}
      </MainLayout>
      </RecordNavigationProvider>
      </UXProvider>
    </AppContextProvider>
  );
}

export default App;
