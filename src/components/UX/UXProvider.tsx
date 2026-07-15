import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import './UXProvider.css';

type ToastKind = 'success' | 'error' | 'info';
type Toast = { id: number; kind: ToastKind; message: string };
type ConfirmOptions = { title: string; message: string; confirmLabel?: string; danger?: boolean };
type UXContextValue = { notify: (message:string, kind?:ToastKind)=>void; confirmAction:(options:ConfirmOptions)=>Promise<boolean> };
const UXContext = createContext<UXContextValue | null>(null);

export const UXProvider: React.FC<React.PropsWithChildren> = ({ children }) => {
  const [toasts,setToasts]=useState<Toast[]>([]);
  const [confirm,setConfirm]=useState<ConfirmOptions|null>(null);
  const resolver=useRef<((value:boolean)=>void)|null>(null);
  const notify=useCallback((message:string,kind:ToastKind='success')=>{ const id=Date.now()+Math.random(); setToasts(t=>[...t,{id,kind,message}]); window.setTimeout(()=>setToasts(t=>t.filter(x=>x.id!==id)),3500); },[]);
  const confirmAction=useCallback((options:ConfirmOptions)=>new Promise<boolean>(resolve=>{resolver.current=resolve;setConfirm(options);}),[]);
  const finish=(value:boolean)=>{resolver.current?.(value);resolver.current=null;setConfirm(null)};
  return <UXContext.Provider value={{notify,confirmAction}}>{children}
    <div className="toast-stack" aria-live="polite">{toasts.map(t=><div key={t.id} className={`os-toast toast-${t.kind}`}>{t.message}</div>)}</div>
    {confirm&&<div className="confirm-overlay" role="presentation"><div className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="confirm-title"><h3 id="confirm-title">{confirm.title}</h3><p>{confirm.message}</p><div className="confirm-actions"><button className="btn-action-secondary" onClick={()=>finish(false)}>Go Back</button><button className={confirm.danger?'btn-confirm-danger':'btn-action-primary'} onClick={()=>finish(true)}>{confirm.confirmLabel||'Confirm'}</button></div></div></div>}
  </UXContext.Provider>;
};
export const useUX=()=>{const value=useContext(UXContext);if(!value)throw new Error('useUX must be used within UXProvider');return value};
