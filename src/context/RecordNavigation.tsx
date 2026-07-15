import React, { createContext, useContext, useState } from 'react';

export type RecordModule = 'inventory'|'grinding'|'production'|'blending'|'sales'|'purchase'|'expenses'|'customers'|'suppliers'|'activity';
export interface RecordFocus { module: RecordModule; recordId: string; nonce: number; }
interface NavigationContextValue { focus: RecordFocus|null; navigateToRecord: (module: RecordModule, recordId: string) => void; clearFocus: () => void; }
const RecordNavigationContext = createContext<NavigationContextValue|undefined>(undefined);
export const RecordNavigationProvider: React.FC<{children:React.ReactNode; setActiveTab:(tab:string)=>void}> = ({children,setActiveTab}) => {
 const [focus,setFocus]=useState<RecordFocus|null>(null);
 const navigateToRecord=(module:RecordModule,recordId:string)=>{ setFocus({module,recordId,nonce:Date.now()}); setActiveTab(module); };
 return <RecordNavigationContext.Provider value={{focus,navigateToRecord,clearFocus:()=>setFocus(null)}}>{children}</RecordNavigationContext.Provider>;
};
export const useRecordNavigation=()=>{const c=useContext(RecordNavigationContext);if(!c)throw new Error('useRecordNavigation must be used within provider');return c;};
