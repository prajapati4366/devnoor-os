import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { dataMode } from '../lib/backend/config';
import { supabase } from '../lib/backend/supabase';

export type DevnoorRole = 'OWNER'|'ADMIN'|'OPERATIONS'|'ACCOUNTS'|'VIEWER'|'LOCAL_PROTOTYPE';
type AuthState = { loading:boolean; user:User|null; session:Session|null; fullName:string; role:DevnoorRole; organizationId:string|null; organizationName:string|null; isCloud:boolean; signIn:(email:string,password:string)=>Promise<string|null>; signOut:()=>Promise<void> };
const AuthContext=createContext<AuthState|null>(null);
const LOCAL_IDENTITY={fullName:'Nooruddin Owner',role:'LOCAL_PROTOTYPE' as const};

export function AuthProvider({children}:{children:ReactNode}){
 const isCloud=dataMode==='supabase'; const [loading,setLoading]=useState(isCloud); const [session,setSession]=useState<Session|null>(null); const [fullName,setFullName]=useState(LOCAL_IDENTITY.fullName); const [role,setRole]=useState<DevnoorRole>(LOCAL_IDENTITY.role); const [organizationId,setOrganizationId]=useState<string|null>(null); const [organizationName,setOrganizationName]=useState<string|null>(null);
 const loadIdentity=async(next:Session|null)=>{setSession(next);if(!isCloud||!supabase){setFullName(LOCAL_IDENTITY.fullName);setRole(LOCAL_IDENTITY.role);setOrganizationId(null);setOrganizationName(null);setLoading(false);return;} if(!next){setFullName('');setRole('VIEWER');setOrganizationId(null);setOrganizationName(null);setLoading(false);return;} await supabase.rpc('ensure_my_devnoor_context'); const {data,error}=await supabase.rpc('get_my_devnoor_context'); if(error||!data?.length){setFullName(next.user.email||'Authenticated User');setRole('VIEWER');setOrganizationId(null);setOrganizationName(null);}else{const row=data[0];setFullName(row.full_name);setRole(row.role);setOrganizationId(row.organization_id);setOrganizationName(row.organization_name);} setLoading(false);};
 useEffect(()=>{if(!isCloud||!supabase){void loadIdentity(null);return;} supabase.auth.getSession().then(({data})=>void loadIdentity(data.session)); const {data:{subscription}}=supabase.auth.onAuthStateChange((_e,s)=>void loadIdentity(s)); return()=>subscription.unsubscribe();},[isCloud]);
 const value=useMemo<AuthState>(()=>({loading,user:session?.user??null,session,fullName,role,organizationId,organizationName,isCloud,signIn:async(email,password)=>{if(!supabase)return 'Cloud authentication is not configured.';setLoading(true);const {error}=await supabase.auth.signInWithPassword({email:email.trim(),password});if(error){setLoading(false);return error.message;}return null;},signOut:async()=>{if(supabase)await supabase.auth.signOut();}}),[loading,session,fullName,role,organizationId,organizationName,isCloud]);
 return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
export function useAuth(){const v=useContext(AuthContext);if(!v)throw new Error('useAuth must be used inside AuthProvider');return v;}
