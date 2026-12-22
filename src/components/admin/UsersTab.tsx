import { useState, useEffect, useRef, useCallback } from 'react';
import { Search, X, UserPlus, Shield, Ban, CheckCircle, KeyRound, MoreHorizontal, Users, Trash2, Pencil, Mail, Copy, Loader2, RefreshCw, Smartphone, Eye, ShieldOff, ShieldCheck, Upload } from 'lucide-react';
import CargaMasivaUsuariosModal from './CargaMasivaUsuariosModal';
import PasswordTemporalLoteModal from './PasswordTemporalLoteModal';
import { supabase } from '../../lib/supabase';
import { iniciarVistaComo } from '../../lib/vistaComo';
import { useAuth } from '../../hooks/useAuth';
import { callAdminUsers, type AdminUserRow, type LinkResult } from '../../lib/adminUsers';
import { fetchPerfiles, fetchRoles, type Perfil, type Rol } from '../../lib/seguridad';

const VISTAS_USUARIOS = ['Todos', 'Activos', 'Pendientes', 'Inactivos', 'Sin 2FA'] as const;
type VistaUsuarios = typeof VISTAS_USUARIOS[number];
function enVistaUsuario(u: AdminUserRow, vista: VistaUsuarios): boolean {
  if (vista === 'Activos') return u.is_active && !!u.last_sign_in_at;
  if (vista === 'Pendientes') return u.is_active && !u.last_sign_in_at;
  if (vista === 'Inactivos') return !u.is_active;
  if (vista === 'Sin 2FA') return u.is_active && !u.mfa_enrolled;
  return true;
}

interface UsersTabProps {
  onToast: (message: string, type: 'success' | 'error') => void;
}

export const field = 'w-full h-10 px-3 border border-rule rounded-lg text-sm text-ink placeholder:text-ink-faint focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand-soft transition';
export const label = 'block text-xs font-semibold text-ink-soft uppercase tracking-wide mb-1.5';
export const primaryBtn = 'inline-flex items-center justify-center gap-2 h-10 px-4 bg-brand text-white font-semibold text-sm rounded-lg hover:bg-brand-deep disabled:opacity-60 disabled:cursor-not-allowed transition-colors';
export const secondaryBtn = 'inline-flex items-center justify-center gap-2 h-10 px-4 bg-white text-ink-soft font-semibold text-sm rounded-lg border border-rule hover:bg-rule-soft disabled:opacity-60 transition-colors';

function formatDate(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('es-MX', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function Modal({ title, subtitle, onClose, children, width = 'max-w-lg' }: { title: string; subtitle?: string; onClose: () => void; children: React.ReactNode; width?: string }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />
      <div className={`relative bg-white rounded-hero shadow-lg border border-rule-soft w-full ${width} mx-4 p-6`}>
        <div className="flex items-start justify-between mb-4">
          <div>
            <h3 className="text-lg font-bold text-ink">{title}</h3>
            {subtitle && <p className="text-sm text-ink-faint mt-0.5">{subtitle}</p>}
          </div>
          <button onClick={onClose} className="text-ink-faint hover:text-ink"><X className="w-5 h-5" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

function Toggle({ checked, onChange, text, hint }: { checked: boolean; onChange: (v: boolean) => void; text: string; hint?: string }) {
  return (
    <label className="flex items-start gap-3 cursor-pointer select-none">
      <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} className="mt-0.5 w-4 h-4 accent-[#0176D3]" />
      <span>
        <span className="block text-sm font-medium text-ink">{text}</span>
        {hint && <span className="block text-xs text-ink-faint">{hint}</span>}
      </span>
    </label>
  );
}

export default function UsersTab({ onToast }: UsersTabProps) {
  const { user: me } = useAuth();
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [vista, setVista] = useState<VistaUsuarios>('Todos');
  const [seleccionados, setSeleccionados] = useState<Set<string>>(new Set());
  const [temporales, setTemporales] = useState<Set<string>>(new Set());
  const [fechasTemporales, setFechasTemporales] = useState<Map<string, string>>(new Map());
  const [showPasswordLote, setShowPasswordLote] = useState(false);
  const seleccionarTodosRef = useRef<HTMLInputElement>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [showCargaMasiva, setShowCargaMasiva] = useState(false);
  const [editUser, setEditUser] = useState<AdminUserRow | null>(null);
  const [deleteUser, setDeleteUser] = useState<AdminUserRow | null>(null);
  const [vistaUser, setVistaUser] = useState<AdminUserRow | null>(null);
  const [resetPwdUser, setResetPwdUser] = useState<AdminUserRow | null>(null);
  const [resetPwdMode, setResetPwdMode] = useState<'email' | 'temp'>('email');
  const [resetPwdCustom, setResetPwdCustom] = useState('');
  const [resetPwdResult, setResetPwdResult] = useState<{ email: string; temp_password: string } | null>(null);
  const [copiedPwd, setCopiedPwd] = useState(false);
  const [reassignTo, setReassignTo] = useState('');
  const [resetMfaUser, setResetMfaUser] = useState<AdminUserRow | null>(null);
  const [exemptUser, setExemptUser] = useState<AdminUserRow | null>(null);
  const [revokeUser, setRevokeUser] = useState<AdminUserRow | null>(null);
  const [linkResult, setLinkResult] = useState<LinkResult | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [menuId, setMenuId] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    const cargarTemporales = async () => {
      try {
        const { data, error } = await supabase.rpc('usuarios_password_temporal');
        if (error) throw error;
        const registros = Array.isArray(data) ? data as { user_id: string; marcado_at: string }[] : [];
        setTemporales(new Set(registros.map(r => r.user_id)));
        setFechasTemporales(new Map(registros.map(r => [r.user_id, r.marcado_at])));
      } catch (cause) {
        console.warn('[usuarios] No se pudieron consultar las contraseñas temporales.', cause);
        setTemporales(new Set()); setFechasTemporales(new Map());
      }
    };
    const consultaTemporales = cargarTemporales();
    try {
      const res = await callAdminUsers<{ users: AdminUserRow[] }>('list');
      setUsers(res.users || []);
      return res.users || [];
    } catch (e: any) {
      onToast(e.message || 'No se pudieron cargar los usuarios.', 'error');
    } finally {
      await consultaTemporales;
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => { loadUsers(); }, [loadUsers]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuId(null); };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  const q = search.trim().toLowerCase();
  const filtered = users.filter(u => enVistaUsuario(u, vista) && (!q || (u.full_name || '').toLowerCase().includes(q) || u.email.toLowerCase().includes(q) || (u.salesforce_id || '').toLowerCase().includes(q)));
  const visiblesSeleccionables = filtered.filter(u => u.id !== me?.id);
  const visiblesSeleccionados = visiblesSeleccionables.filter(u => seleccionados.has(u.id)).length;
  const todosSeleccionados = visiblesSeleccionables.length > 0 && visiblesSeleccionados === visiblesSeleccionables.length;
  useEffect(() => {
    if (seleccionarTodosRef.current) seleccionarTodosRef.current.indeterminate = visiblesSeleccionados > 0 && !todosSeleccionados;
  }, [visiblesSeleccionados, todosSeleccionados]);
  const cambiarSeleccion = (id: string) => setSeleccionados(prev => {
    const siguiente = new Set(prev);
    if (siguiente.has(id)) siguiente.delete(id); else siguiente.add(id);
    return siguiente;
  });

  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key);
    try { await fn(); } catch (e: any) { onToast(e.message || 'Ocurrió un error.', 'error'); } finally { setBusy(null); }
  }

  const sendLink = (u: AdminUserRow) => run(`link-${u.id}`, async () => {
    const res = await callAdminUsers<LinkResult>('send_link', { user_id: u.id });
    setLinkResult(res);
  });

  const toggleActive = (u: AdminUserRow) => run(`active-${u.id}`, async () => {
    await callAdminUsers('update_user', { user_id: u.id, is_active: !u.is_active });
    onToast(u.is_active ? 'Usuario desactivado' : 'Usuario activado', 'success');
    await loadUsers();
  });

  return (
    <div>
      <div className="flex items-start justify-between gap-4 mb-5">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-bold text-ink"><Users className="w-5 h-5 text-brand" /> Usuarios</h2>
          <p className="text-sm text-ink-faint mt-1">Invita, crea y administra las cuentas que tienen acceso a Cotizador.</p>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <button onClick={loadUsers} disabled={loading} className={secondaryBtn} title="Actualizar"><RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /></button>
          <button onClick={() => setShowCargaMasiva(true)} disabled={loading} className={secondaryBtn}><Upload className="w-4 h-4" /> Carga masiva</button>
          <button onClick={() => setShowCreate(true)} className={primaryBtn}><UserPlus className="w-4 h-4" /> Nuevo usuario</button>
        </div>
      </div>

      <div className="relative mb-4 max-w-sm">
        <Search className="w-4 h-4 text-ink-faint absolute left-3 top-1/2 -translate-y-1/2" />
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Buscar por nombre, correo o ID Salesforce…" className={`${field} pl-9`} />
      </div>

      <div className="mb-4 flex overflow-x-auto border-b border-rule" role="tablist" aria-label="Estado de usuarios">
        {VISTAS_USUARIOS.map(v => <button key={v} role="tab" aria-selected={vista === v} onClick={() => setVista(v)} className={`whitespace-nowrap border-b-2 px-4 py-3 text-sm font-semibold ${vista === v ? 'border-brand text-brand' : 'border-transparent text-ink-soft hover:text-brand'}`}>{v} ({users.filter(u => enVistaUsuario(u, v)).length})</button>)}
      </div>
      {seleccionados.size > 0 && <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg bg-brand-soft p-4 text-sm text-brand-deep"><strong>{seleccionados.size} seleccionados</strong><button className={secondaryBtn} onClick={() => setShowPasswordLote(true)}><KeyRound className="h-4 w-4" /> Asignar contraseña temporal</button><button className="font-semibold hover:underline" onClick={() => setSeleccionados(new Set())}>Limpiar selección</button></div>}
      <div className="border border-rule rounded-card overflow-visible">
        <table className="w-full text-sm">
          <thead className="bg-rule-soft border-b border-rule">
            <tr>
              <th className="px-3 py-2.5 w-10"><input ref={seleccionarTodosRef} type="checkbox" aria-label="Seleccionar todos los usuarios visibles" checked={todosSeleccionados} disabled={!visiblesSeleccionables.length} onChange={() => setSeleccionados(prev => { const siguiente = new Set(prev); visiblesSeleccionables.forEach(u => { if (todosSeleccionados) siguiente.delete(u.id); else siguiente.add(u.id); }); return siguiente; })} className="h-4 w-4 accent-[#0176D3]" /></th>
              <th className="text-left px-4 py-2.5 text-xs font-semibold text-ink-soft uppercase tracking-wider">Usuario</th>
              <th className="text-left px-4 py-2.5 text-xs font-semibold text-ink-soft uppercase tracking-wider">Teléfono</th>
              <th className="text-left px-4 py-2.5 text-xs font-semibold text-ink-soft uppercase tracking-wider">ID Salesforce</th>
              <th className="text-left px-4 py-2.5 text-xs font-semibold text-ink-soft uppercase tracking-wider">Perfil</th>
              <th className="text-left px-4 py-2.5 text-xs font-semibold text-ink-soft uppercase tracking-wider">Rol</th>
              <th className="text-left px-4 py-2.5 text-xs font-semibold text-ink-soft uppercase tracking-wider">Estado</th>
              <th className="text-left px-4 py-2.5 text-xs font-semibold text-ink-soft uppercase tracking-wider">2FA</th>
              <th className="text-left px-4 py-2.5 text-xs font-semibold text-ink-soft uppercase tracking-wider">Último acceso</th>
              <th className="w-12" />
            </tr>
          </thead>
          <tbody>
            {loading && users.length === 0 ? (
              <tr><td colSpan={10} className="px-4 py-8 text-center text-ink-faint">Cargando…</td></tr>
            ) : filtered.length === 0 ? (
              <tr><td colSpan={10} className="px-4 py-8 text-center text-ink-faint">No hay usuarios en esta vista.</td></tr>
            ) : filtered.map(u => {
              const pending = !u.last_sign_in_at;
              const isMe = me?.id === u.id;
              return (
                <tr key={u.id} className="border-b border-rule-soft hover:bg-rule-soft/50">
                  <td className="px-3 py-3"><input type="checkbox" checked={seleccionados.has(u.id)} disabled={isMe} title={isMe ? 'No puedes asignarte una contraseña temporal a ti mismo.' : undefined} aria-label={`Seleccionar a ${u.full_name || u.email}`} onChange={() => cambiarSeleccion(u.id)} className="h-4 w-4 accent-[#0176D3]" /></td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-ink">{u.full_name || '—'}{isMe && <span className="ml-2 text-[10px] font-semibold text-brand bg-brand-soft px-1.5 py-px rounded-full">Tú</span>}</div>
                    <div className="text-xs text-ink-faint">{u.email}</div>
                  </td>
                  <td className="px-4 py-3 text-ink-soft">{u.phone || '—'}</td>
                  <td className="px-4 py-3 text-ink-soft font-mono text-xs">{u.salesforce_id || '—'}</td>
                  <td className="px-4 py-3">
                    {u.is_admin
                      ? <span className="inline-flex items-center gap-1 text-xs font-semibold text-purple bg-purple-soft px-2 py-0.5 rounded-full"><Shield className="w-3 h-3" /> {u.perfil_nombre || 'Administrador'}</span>
                      : <span className="text-xs font-semibold text-ink-soft bg-rule-soft px-2 py-0.5 rounded-full">{u.perfil_nombre || 'Sin perfil'}</span>}
                  </td>
                  <td className="px-4 py-3 text-xs text-ink-soft">{u.rol_nombre || <span className="text-ink-faint">Sin rol</span>}</td>
                  <td className="px-4 py-3">
                    {!u.is_active
                      ? <span className="text-xs font-semibold text-bad bg-bad-soft px-2 py-0.5 rounded-full">Inactivo</span>
                      : pending
                        ? <span className="text-xs font-semibold text-warn bg-warn-soft px-2 py-0.5 rounded-full">Pendiente</span>
                        : <span className="text-xs font-semibold text-good bg-good-soft px-2 py-0.5 rounded-full">Activo</span>}
                    {temporales.has(u.id) && <span className="mt-1 inline-block rounded-full bg-warn-soft px-2 py-0.5 text-[10px] font-semibold text-warn" title={`Aún no cambia la contraseña temporal asignada el ${new Date(fechasTemporales.get(u.id) || '').toLocaleDateString('es-MX', { day: '2-digit', month: '2-digit', year: 'numeric' })}`}>Contraseña temporal</span>}
                  </td>
                  <td className="px-4 py-3">
                    {u.mfa_exento_hasta ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-warn bg-warn-soft px-2 py-0.5 rounded-full">
                        <ShieldOff className="w-3 h-3" />
                        Exento hasta {new Date(u.mfa_exento_hasta).toLocaleString('es-MX', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                      </span>
                    ) : u.mfa_enrolled ? (
                      <span className="inline-flex items-center gap-1 text-xs text-good"><CheckCircle className="w-3.5 h-3.5" /> Sí</span>
                    ) : (
                      <span className="text-xs text-ink-faint">No</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-ink-soft whitespace-nowrap">{formatDate(u.last_sign_in_at)}</td>
                  <td className="px-2 py-3 relative">
                    <button onClick={() => setMenuId(menuId === u.id ? null : u.id)} className="w-8 h-8 flex items-center justify-center rounded-lg text-ink-faint hover:bg-rule-soft hover:text-ink">
                      {busy && busy.endsWith(u.id) ? <Loader2 className="w-4 h-4 animate-spin" /> : <MoreHorizontal className="w-4 h-4" />}
                    </button>
                    {menuId === u.id && (
                      <div ref={menuRef} className="absolute right-2 top-10 z-30 w-60 bg-white border border-rule rounded-card shadow-md py-1">
                        <MenuItem icon={<Pencil className="w-4 h-4" />} text="Editar" onClick={() => { setMenuId(null); setEditUser(u); }} />
                        {pending && <MenuItem icon={<Mail className="w-4 h-4" />} text="Reenviar invitación" onClick={() => { setMenuId(null); sendLink(u); }} />}
                        <MenuItem icon={<KeyRound className="w-4 h-4" />} text="Restablecer contraseña" disabled={isMe} onClick={() => { setMenuId(null); setResetPwdMode('email'); setResetPwdCustom(''); setResetPwdResult(null); setCopiedPwd(false); setResetPwdUser(u); }} />
                        <MenuItem icon={<Smartphone className="w-4 h-4" />} text="Restablecer 2FA" disabled={!u.mfa_enrolled} onClick={() => { setMenuId(null); setResetMfaUser(u); }} />
                        {u.mfa_exento_hasta ? (
                          <MenuItem icon={<ShieldCheck className="w-4 h-4" />} text="Quitar acceso sin 2FA" disabled={isMe} onClick={() => { setMenuId(null); setRevokeUser(u); }} />
                        ) : (
                          <MenuItem icon={<ShieldOff className="w-4 h-4" />} text="Permitir acceso sin 2FA" disabled={isMe || !u.is_active} onClick={() => { setMenuId(null); setExemptUser(u); }} />
                        )}
                        <MenuItem icon={<Eye className="w-4 h-4" />} text="Iniciar sesión como" disabled={isMe || !u.is_active} onClick={() => { setMenuId(null); setVistaUser(u); }} />
                        <MenuItem icon={u.is_active ? <Ban className="w-4 h-4" /> : <CheckCircle className="w-4 h-4" />} text={u.is_active ? 'Desactivar' : 'Activar'} disabled={isMe} onClick={() => { setMenuId(null); toggleActive(u); }} />
                        <div className="my-1 border-t border-rule-soft" />
                        <MenuItem icon={<Trash2 className="w-4 h-4" />} text="Eliminar" danger disabled={isMe} onClick={() => { setMenuId(null); setDeleteUser(u); }} />
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {showPasswordLote && <PasswordTemporalLoteModal users={users.filter(u => seleccionados.has(u.id) && u.id !== me?.id)} onClose={() => setShowPasswordLote(false)} onDone={async () => { await loadUsers(); setSeleccionados(new Set()); }} onToast={onToast} />}
      {showCargaMasiva && <CargaMasivaUsuariosModal users={users} onToast={onToast} onDone={loadUsers} onClose={() => setShowCargaMasiva(false)} />}
      {showCreate && (
        <UserFormModal
          onClose={() => setShowCreate(false)}
          onSaved={(res) => { setShowCreate(false); loadUsers(); if (res) setLinkResult(res); }}
          onToast={onToast}
        />
      )}
      {editUser && (
        <UserFormModal
          user={editUser}
          isMe={me?.id === editUser.id}
          onClose={() => setEditUser(null)}
          onSaved={() => { setEditUser(null); onToast('Usuario actualizado', 'success'); loadUsers(); }}
          onToast={onToast}
        />
      )}

      {linkResult && (
        <Modal title={linkResult.mode === 'invite' ? 'Invitación' : 'Enlace de acceso'} subtitle={linkResult.email} onClose={() => setLinkResult(null)}>
          {linkResult.sent_user ? (
            <div className="flex items-start gap-2 text-sm text-good bg-good-soft border border-good/20 rounded-lg px-3 py-2 mb-3">
              <CheckCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
              <span>El correo fue enviado al usuario{linkResult.sent_admin ? ' y recibiste una copia en tu correo' : ''}.</span>
            </div>
          ) : (
            <div className="flex items-start gap-2 text-sm text-warn bg-warn-soft border border-warn/20 rounded-lg px-3 py-2 mb-3">
              <Ban className="w-4 h-4 mt-0.5 flex-shrink-0" />
              <span>No se pudo enviar el correo{linkResult.error ? ` (${linkResult.error})` : ''}. Comparte el enlace de abajo con el usuario.</span>
            </div>
          )}
          {linkResult.link && (
            <div>
              <label className={label}>Enlace de acceso <span className="text-ink-faint font-normal normal-case tracking-normal">(un solo uso, vence en 24 h)</span></label>
              <div className="flex gap-2">
                <input readOnly value={linkResult.link} onFocus={e => e.target.select()} className={`${field} font-mono text-xs bg-rule-soft`} />
                <button onClick={() => { navigator.clipboard.writeText(linkResult.link || '').then(() => onToast('Enlace copiado', 'success')); }} className={primaryBtn}><Copy className="w-4 h-4" /> Copiar</button>
              </div>
              <p className="mt-2 text-xs text-ink-faint">Cualquier persona con el enlace puede entrar a la cuenta: compártelo solo con el usuario.</p>
            </div>
          )}
          <div className="flex justify-end mt-5"><button onClick={() => setLinkResult(null)} className={secondaryBtn}>Cerrar</button></div>
        </Modal>
      )}

      {resetMfaUser && (
        <Modal title="Restablecer 2FA" subtitle={resetMfaUser.email} onClose={() => setResetMfaUser(null)}>
          <p className="text-sm text-ink-soft mb-5">Se eliminará la app de autenticación registrada. En su siguiente inicio de sesión, el usuario deberá configurar el 2FA de nuevo. Úsalo cuando cambió de teléfono o perdió acceso a su autenticador.</p>
          <div className="flex justify-end gap-2">
            <button onClick={() => setResetMfaUser(null)} className={secondaryBtn}>Cancelar</button>
            <button disabled={busy !== null} className={primaryBtn} onClick={() => { const u = resetMfaUser; setResetMfaUser(null); run(`mfa-${u.id}`, async () => { await callAdminUsers('reset_mfa', { user_id: u.id }); onToast('2FA restablecido', 'success'); await loadUsers(); }); }}>
              <KeyRound className="w-4 h-4" /> Restablecer
            </button>
          </div>
        </Modal>
      )}

      {resetPwdUser && (
        <Modal title="Restablecer contraseña" subtitle={resetPwdUser.email} onClose={() => { setResetPwdUser(null); setResetPwdResult(null); }}>
          {resetPwdResult ? (
            <div>
              <p className="text-sm text-ink-soft mb-3">Contraseña temporal asignada a <strong>{resetPwdResult.email}</strong>. Cópiala ahora: <strong>no se vuelve a mostrar</strong>.</p>
              <div className="flex items-center gap-2 mb-2">
                <code className="flex-1 h-11 px-3 flex items-center bg-rule-soft border border-rule rounded-lg font-mono text-base tracking-wider text-ink select-all">{resetPwdResult.temp_password}</code>
                <button
                  onClick={() => { navigator.clipboard.writeText(resetPwdResult.temp_password).then(() => { setCopiedPwd(true); setTimeout(() => setCopiedPwd(false), 2000); }); }}
                  className={secondaryBtn}
                  title="Copiar"
                >
                  {copiedPwd ? <CheckCircle className="w-4 h-4 text-good" /> : <Copy className="w-4 h-4" />} {copiedPwd ? 'Copiada' : 'Copiar'}
                </button>
              </div>
              <p className="text-xs text-ink-faint mb-5">Compártela por un canal seguro y pídele al usuario que la cambie desde su perfil. Su 2FA no cambia; si también la perdió, usa "Restablecer 2FA".</p>
              <p className="text-[11px] text-ink-faint/70 mb-5">Si además el usuario no tiene su autenticador, usa "Permitir acceso sin 2FA" en el menú.</p>
              <div className="flex justify-end">
                <button onClick={() => { setResetPwdUser(null); setResetPwdResult(null); }} className={primaryBtn}>Listo</button>
              </div>
            </div>
          ) : (
            <div>
              <div className="space-y-2 mb-4">
                <label className={`flex items-start gap-3 p-3 border rounded-card cursor-pointer ${resetPwdMode === 'email' ? 'border-brand bg-brand-soft/40' : 'border-rule hover:bg-rule-soft'}`}>
                  <input type="radio" className="mt-0.5 accent-[#0176D3]" checked={resetPwdMode === 'email'} onChange={() => setResetPwdMode('email')} />
                  <span>
                    <span className="block text-sm font-semibold text-ink">Enviar correo de restablecimiento</span>
                    <span className="block text-xs text-ink-faint">El usuario recibe un enlace y define su contraseña nueva. Es la opción recomendada.</span>
                  </span>
                </label>
                <label className={`flex items-start gap-3 p-3 border rounded-card cursor-pointer ${resetPwdMode === 'temp' ? 'border-brand bg-brand-soft/40' : 'border-rule hover:bg-rule-soft'}`}>
                  <input type="radio" className="mt-0.5 accent-[#0176D3]" checked={resetPwdMode === 'temp'} onChange={() => setResetPwdMode('temp')} />
                  <span>
                    <span className="block text-sm font-semibold text-ink">Asignar contraseña temporal</span>
                    <span className="block text-xs text-ink-faint">Tú se la comunicas. Útil si el correo no le llega o está contigo en la llamada.</span>
                  </span>
                </label>
              </div>
              {resetPwdMode === 'temp' && (
                <div className="mb-4">
                  <label className={label}>Contraseña <span className="text-ink-faint font-normal normal-case tracking-normal">(déjala vacía para generar una)</span></label>
                  <input type="text" value={resetPwdCustom} onChange={e => setResetPwdCustom(e.target.value)} className={`${field} font-mono`} placeholder="Mín. 8 caracteres" autoComplete="off" />
                </div>
              )}
              <div className="flex justify-end gap-2">
                <button onClick={() => setResetPwdUser(null)} className={secondaryBtn} disabled={busy !== null}>Cancelar</button>
                <button
                  disabled={busy !== null || (resetPwdMode === 'temp' && resetPwdCustom !== '' && resetPwdCustom.length < 8)}
                  className={primaryBtn}
                  onClick={() => {
                    const u = resetPwdUser;
                    if (resetPwdMode === 'email') { setResetPwdUser(null); sendLink(u); return; }
                    run(`pwd-${u.id}`, async () => {
                      const res = await callAdminUsers('reset_password', { user_id: u.id, password: resetPwdCustom || null }) as { email: string; temp_password: string };
                      setResetPwdResult({ email: res.email, temp_password: res.temp_password });
                      try {
                        const { error } = await supabase.rpc('marcar_password_temporal', { p_user_ids: [u.id] });
                        if (error) console.warn('[usuarios] No se pudo activar el cambio obligatorio.', error);
                      } catch (cause) { console.warn('[usuarios] No se pudo activar el cambio obligatorio.', cause); }
                    });
                  }}
                >
                  <KeyRound className="w-4 h-4" /> {resetPwdMode === 'email' ? 'Enviar correo' : 'Asignar contraseña'}
                </button>
              </div>
            </div>
          )}
        </Modal>
      )}

      {vistaUser && (
        <Modal title="Iniciar sesión como" subtitle={vistaUser.email} onClose={() => setVistaUser(null)}>
          <p className="text-sm text-ink-soft mb-2">
            Vas a ver Cotizador exactamente como lo ve <strong>{vistaUser.full_name || vistaUser.email}</strong>: sus propuestas, sus permisos y su menú. No se pide contraseña ni 2FA del usuario.
          </p>
          <ul className="text-xs text-ink-faint list-disc pl-5 mb-5 space-y-1">
            <li>Verás un banner naranja arriba mientras la vista esté activa; desde ahí sales cuando quieras.</li>
            <li>Lo que crees o edites en la vista queda a nombre de ese usuario.</li>
            <li>La vista caduca sola a las 2 horas y queda registrada en la bitácora.</li>
          </ul>
          <div className="flex justify-end gap-2">
            <button onClick={() => setVistaUser(null)} className={secondaryBtn} disabled={busy !== null}>Cancelar</button>
            <button
              disabled={busy !== null}
              className={primaryBtn}
              onClick={() => { const u = vistaUser; setVistaUser(null); run(`vista-${u.id}`, async () => { await iniciarVistaComo(u.id); window.location.reload(); }); }}
            >
              <Eye className="w-4 h-4" /> Entrar como {vistaUser.full_name?.split(' ')[0] || 'usuario'}
            </button>
          </div>
        </Modal>
      )}

      {deleteUser && (
        <Modal title="Eliminar usuario" subtitle={deleteUser.email} onClose={() => { setDeleteUser(null); setReassignTo(''); }}>
          <p className="text-sm text-ink-soft mb-4">Esta acción es permanente: se elimina la cuenta y su acceso a Cotizador. Las cotizaciones existentes no se borran. Si solo quieres bloquear el acceso temporalmente, usa <strong>Desactivar</strong>.</p>
          <div className="mb-5">
            <label className={label}>Reasignar sus cotizaciones a <span className="text-ink-faint font-normal normal-case tracking-normal">(recomendado)</span></label>
            <select value={reassignTo} onChange={e => setReassignTo(e.target.value)} className={field}>
              <option value="">— No reasignar (quedan sin dueño) —</option>
              {users.filter(x => x.id !== deleteUser.id && x.is_active).map(x => (
                <option key={x.id} value={x.id}>{x.full_name || x.email}{x.full_name ? ` · ${x.email}` : ''}</option>
              ))}
            </select>
            <p className="mt-1.5 text-xs text-ink-faint">Las cotizaciones sin dueño solo las verán los perfiles con "Ver todos los datos".</p>
          </div>
          <div className="flex justify-end gap-2">
            <button onClick={() => { setDeleteUser(null); setReassignTo(''); }} className={secondaryBtn}>Cancelar</button>
            <button disabled={busy !== null} className="inline-flex items-center gap-2 h-10 px-4 bg-bad text-white font-semibold text-sm rounded-lg hover:opacity-90 disabled:opacity-60" onClick={() => { const u = deleteUser; const target = reassignTo || null; setDeleteUser(null); setReassignTo(''); run(`del-${u.id}`, async () => { await callAdminUsers('delete_user', { user_id: u.id, reassign_to: target }); onToast('Usuario eliminado', 'success'); await loadUsers(); }); }}>
              <Trash2 className="w-4 h-4" /> Eliminar definitivamente
            </button>
          </div>
        </Modal>
      )}

      {revokeUser && (
        <Modal title="Quitar acceso sin 2FA" subtitle={revokeUser.email} onClose={() => setRevokeUser(null)}>
          <p className="text-sm text-ink-soft mb-5">Se volverá a exigir la verificación en dos pasos. Si el usuario tiene una sesión abierta, al recargar o al vencer la exención se le pedirá el 2FA.</p>
          <div className="flex justify-end gap-2">
            <button onClick={() => setRevokeUser(null)} className={secondaryBtn}>Cancelar</button>
            <button disabled={busy !== null} className={primaryBtn} onClick={() => { const u = revokeUser; setRevokeUser(null); run(`revoke-${u.id}`, async () => { await callAdminUsers('revoke_mfa_exemption', { user_id: u.id }); onToast('Se volvió a exigir el 2FA', 'success'); await loadUsers(); }); }}>
              <ShieldCheck className="w-4 h-4" /> Quitar exención
            </button>
          </div>
        </Modal>
      )}

      {exemptUser && (
        <MfaExemptionModal
          user={exemptUser}
          busy={busy}
          onClose={() => setExemptUser(null)}
          onGrant={(u, hours, resetFactors, motivo) => {
            setExemptUser(null);
            run(`exempt-${u.id}`, async () => {
              const res = await callAdminUsers<{ mfa_exento_hasta?: string }>('grant_mfa_exemption', {
                user_id: u.id, hours, reset_factors: resetFactors, motivo,
              });
              const hastaStr = res.mfa_exento_hasta
                ? new Date(res.mfa_exento_hasta).toLocaleString('es-MX', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
                : '';
              onToast(`Acceso sin 2FA hasta ${hastaStr}`, 'success');
              await loadUsers();
            });
          }}
        />
      )}
    </div>
  );
}

function MenuItem({ icon, text, onClick, danger, disabled }: { icon: React.ReactNode; text: string; onClick: () => void; danger?: boolean; disabled?: boolean }) {
  return (
    <button onClick={onClick} disabled={disabled} className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm text-left disabled:opacity-40 disabled:cursor-not-allowed ${danger ? 'text-bad hover:bg-bad-soft' : 'text-ink hover:bg-rule-soft'}`}>
      <span className={danger ? 'text-bad' : 'text-ink-faint'}>{icon}</span>{text}
    </button>
  );
}

function UserFormModal({ user, isMe, onClose, onSaved, onToast }: { user?: AdminUserRow; isMe?: boolean; onClose: () => void; onSaved: (link?: LinkResult | null) => void; onToast: (m: string, t: 'success' | 'error') => void }) {
  const editing = !!user;
  const [email, setEmail] = useState(user?.email || '');
  const [fullName, setFullName] = useState(user?.full_name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [salesforceId, setSalesforceId] = useState(user?.salesforce_id || '');
  const [perfilId, setPerfilId] = useState(user?.perfil_id || '');
  const [rolId, setRolId] = useState(user?.rol_id || '');
  const [perfiles, setPerfiles] = useState<Perfil[]>([]);
  const [roles, setRoles] = useState<Rol[]>([]);
  const [verInventario, setVerInventario] = useState(user?.ver_inventario || false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([fetchPerfiles(), fetchRoles()])
      .then(([{ perfiles: ps }, rs]) => {
        if (cancelled) return;
        setPerfiles(ps); setRoles(rs);
        if (!user && !perfilId) {
          const std = ps.find(p => !p.is_system);
          if (std) setPerfilId(std.id);
        }
      })
      .catch(e => onToast(e.message || 'No se pudieron cargar perfiles y roles.', 'error'));
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const rolOptions = (() => {
    const byParent: Record<string, Rol[]> = {};
    for (const r of roles) (byParent[r.parent_id || 'root'] ||= []).push(r);
    const out: { id: string; label: string }[] = [];
    const walk = (pid: string, depth: number) => (byParent[pid] || []).forEach(r => { out.push({ id: r.id, label: `${'— '.repeat(depth)}${r.name}` }); walk(r.id, depth + 1); });
    walk('root', 0);
    return out;
  })();
  const [setPasswordNow, setSetPasswordNow] = useState(false);
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    setError('');
    if (!fullName.trim()) { setError('El nombre completo es obligatorio.'); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setError('Escribe un correo válido.'); return; }
    if (!perfilId) { setError('Selecciona un perfil.'); return; }
    if (!editing && setPasswordNow && password.length < 8) { setError('La contraseña debe tener al menos 8 caracteres.'); return; }
    setSaving(true);
    try {
      if (editing && user) {
        await callAdminUsers('update_user', {
          user_id: user.id, email: email.trim(), full_name: fullName.trim(), phone: phone.trim() || null,
          salesforce_id: salesforceId.trim() || null, perfil_id: perfilId, rol_id: rolId || null, ver_inventario: verInventario,
        });
        onSaved();
      } else {
        const res = await callAdminUsers<LinkResult & { user_id: string }>('create', {
          email: email.trim(), full_name: fullName.trim(), phone: phone.trim() || null,
          salesforce_id: salesforceId.trim() || null, perfil_id: perfilId, rol_id: rolId || null, ver_inventario: verInventario,
          password: setPasswordNow ? password : null,
        });
        onToast(`Usuario ${email.trim()} creado`, 'success');
        onSaved(res);
      }
    } catch (e: any) {
      setError(e.message || 'No se pudo guardar.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={editing ? 'Editar usuario' : 'Nuevo usuario'} subtitle={editing ? undefined : 'Se enviará un correo con un enlace para definir su contraseña y configurar el 2FA.'} onClose={onClose}>
      {error && <div className="mb-4 p-3 bg-bad-soft border border-bad/20 rounded-lg text-sm text-bad font-medium">{error}</div>}
      <div className="space-y-4">
        <div>
          <label className={label}>Nombre completo *</label>
          <input value={fullName} onChange={e => setFullName(e.target.value)} className={field} placeholder="Nombre y apellidos" autoFocus />
        </div>
        <div>
          <label className={label}>Correo electrónico *</label>
          <input type="email" value={email} onChange={e => setEmail(e.target.value)} className={field} placeholder="usuario@empresa.com" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={label}>Teléfono</label>
            <input value={phone} onChange={e => setPhone(e.target.value)} className={field} placeholder="81 1234 5678" />
          </div>
          <div>
            <label className={label}>ID Salesforce <span className="text-ink-faint font-normal normal-case tracking-normal">(opcional)</span></label>
            <input value={salesforceId} onChange={e => setSalesforceId(e.target.value)} className={`${field} font-mono`} placeholder="005…" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={label}>Perfil *</label>
            <select value={perfilId} onChange={e => setPerfilId(e.target.value)} className={field}>
              <option value="">— Selecciona —</option>
              {perfiles.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <p className="mt-1 text-xs text-ink-faint">{isMe ? 'No puedes asignarte un perfil sin permiso de administrar usuarios.' : 'Define qué puede hacer.'}</p>
          </div>
          <div>
            <label className={label}>Rol</label>
            <select value={rolId} onChange={e => setRolId(e.target.value)} className={field}>
              <option value="">— Sin rol —</option>
              {rolOptions.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
            </select>
            <p className="mt-1 text-xs text-ink-faint">Define qué puede ver (jerarquía).</p>
          </div>
        </div>
        <div className="space-y-3 pt-1">
          <Toggle checked={verInventario} onChange={setVerInventario} text="Puede ver inventario" hint="Muestra la casilla «Mostrar inventario» en Validar productos, aunque su perfil no incluya este permiso." />
          {!editing && (
            <Toggle checked={setPasswordNow} onChange={v => { setSetPasswordNow(v); if (!v) setPassword(''); }} text="Definir contraseña inicial ahora" hint="Si no la defines, el usuario la creará desde el enlace del correo." />
          )}
          {!editing && setPasswordNow && (
            <div>
              <label className={label}>Contraseña inicial</label>
              <input type="text" value={password} onChange={e => setPassword(e.target.value)} className={`${field} font-mono`} placeholder="Mín. 8 caracteres" autoComplete="off" />
            </div>
          )}
        </div>
      </div>
      <div className="flex justify-end gap-2 mt-6">
        <button onClick={onClose} className={secondaryBtn} disabled={saving}>Cancelar</button>
        <button onClick={submit} className={primaryBtn} disabled={saving}>
          {saving && <Loader2 className="w-4 h-4 animate-spin" />}
          {editing ? 'Guardar cambios' : (setPasswordNow ? 'Crear usuario' : 'Crear e invitar')}
        </button>
      </div>
    </Modal>
  );
}

const EXEMPT_HOURS = [1, 12, 24, 36, 72] as const;

function MfaExemptionModal({ user, busy, onClose, onGrant }: {
  user: AdminUserRow;
  busy: string | null;
  onClose: () => void;
  onGrant: (u: AdminUserRow, hours: number, resetFactors: boolean, motivo: string) => void;
}) {
  const [hours, setHours] = useState(24);
  const [resetFactors, setResetFactors] = useState(true);
  const [motivo, setMotivo] = useState('');

  const motivoOk = motivo.trim().length >= 5 && motivo.trim().length <= 300;

  return (
    <Modal title="Permitir acceso sin 2FA" subtitle={user.email} onClose={onClose}>
      <div className="space-y-5">
        <div>
          <label className="block text-xs font-semibold text-ink-soft uppercase tracking-wide mb-2">Duración</label>
          <div className="flex gap-2">
            {EXEMPT_HOURS.map(h => (
              <button
                key={h}
                onClick={() => setHours(h)}
                className={`h-9 px-3.5 rounded-full text-sm font-semibold border transition-colors ${hours === h ? 'bg-brand-soft border-brand text-brand' : 'bg-white border-rule text-ink-soft hover:bg-rule-soft'}`}
              >
                {h} h
              </button>
            ))}
          </div>
        </div>

        <Toggle
          checked={resetFactors}
          onChange={setResetFactors}
          text="Borrar sus factores de 2FA actuales (celular perdido o cambiado)"
          hint="Al configurar de nuevo, registrará su autenticador desde cero."
        />

        <div>
          <label className="block text-xs font-semibold text-ink-soft uppercase tracking-wide mb-1.5">
            Motivo *
          </label>
          <textarea
            value={motivo}
            onChange={e => { if (e.target.value.length <= 300) setMotivo(e.target.value); }}
            placeholder="Ej. Cambió de celular y no tiene acceso a su autenticador"
            rows={3}
            className="w-full px-3 py-2 border border-rule rounded-lg text-sm text-ink placeholder:text-ink-faint focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand-soft transition resize-none"
          />
          <div className="flex justify-between mt-1">
            <span className={`text-[11px] ${motivo.trim().length < 5 ? 'text-warn' : 'text-ink-faint'}`}>
              Mínimo 5 caracteres
            </span>
            <span className="text-[11px] text-ink-faint">{motivo.length}/300</span>
          </div>
        </div>

        <div className="p-3 bg-warn-soft border border-warn/20 rounded-lg text-xs text-warn leading-relaxed">
          Durante este tiempo la cuenta queda protegida solo con la contraseña.
          El 2FA se volverá a exigir automáticamente al vencer, o antes si el usuario lo configura.
        </div>
      </div>

      <div className="flex justify-end gap-2 mt-6">
        <button onClick={onClose} className="inline-flex items-center justify-center gap-2 h-10 px-4 bg-white text-ink-soft font-semibold text-sm rounded-lg border border-rule hover:bg-rule-soft disabled:opacity-60 transition-colors" disabled={busy !== null}>Cancelar</button>
        <button
          disabled={busy !== null || !motivoOk}
          className="inline-flex items-center justify-center gap-2 h-10 px-4 bg-brand text-white font-semibold text-sm rounded-lg hover:bg-brand-deep disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
          onClick={() => onGrant(user, hours, resetFactors, motivo.trim())}
        >
          {busy && <Loader2 className="w-4 h-4 animate-spin" />}
          <ShieldOff className="w-4 h-4" /> Permitir acceso
        </button>
      </div>
    </Modal>
  );
}
