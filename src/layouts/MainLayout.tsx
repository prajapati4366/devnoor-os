import React from 'react';
import { Header } from '../components/Header/Header';
import { Sidebar } from '../components/Sidebar/Sidebar';
import './MainLayout.css';
import { useApp } from '../context/AppContext';
import { getStorageCorruption } from '../utils/persistence';

interface MainLayoutProps {
  children: React.ReactNode;
  activeTabLabel: string;
  activeTab: string;
  setActiveTab: (tabId: string) => void;
}

export const MainLayout: React.FC<MainLayoutProps> = ({ 
  children, 
  activeTabLabel, 
  activeTab, 
  setActiveTab 
}) => {
  const { storageHealthy, persistenceError } = useApp();
  return (
    <div className="os-layout">
      <Header activeTabLabel={activeTabLabel} />
      {!storageHealthy && <div style={{position:'fixed',top:64,left:260,right:0,zIndex:1200,background:'#7f1d1d',color:'#fff',padding:'10px 18px',fontWeight:800,fontSize:13,textAlign:'center'}}>DATA SAFETY MODE — STOP ENTRY. {persistenceError || getStorageCorruption() || 'Data save failed. Stop entry and recover before continuing.'}</div>}
      <div className="os-body">
        <Sidebar activeTab={activeTab} setActiveTab={setActiveTab} />
        <main className="os-content-viewport">
          <div className="os-app-window">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
};
