import { useState } from 'react';
import { Eye, EyeOff, FileText, KeyRound, Loader2 } from 'lucide-react';
import { supabase } from '../lib/supabase';

interface Props { onDone: () => void }
export default function CambiarPasswordTemporalScreen({ onDone }: Props) {
  const [password, setPassword] = useState('');
  const [confirmacion, setConfirmacion] = useState('');
  const [visible, setVisible] = useState(false);
  const [confirmacionVisible, setConfirmacionVisible] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const guardar = async (evento: React.FormEvent) => {
    evento.preventDefault(); setError('');
    if (password.length < 8) { setError('La contraseña debe tener al menos 8 caracteres.'); return; }
    if (password !== confirmacion) { setError('Las contraseñas no coinciden.'); return; }
    setOcupado(true);
    try {
      const { error: errorPassword } = await supabase.auth.updateUser({ password });
      if (errorPassword) {
        if (errorPassword.code === 'same_password' || /same.*password|password.*same|igual.*anterior|distinta.*anterior/i.test(errorPassword.message)) {
          setError('La nueva contraseña debe ser distinta de la temporal.'); return;
        }
        setError('No se pudo guardar la contraseña. Intenta de nuevo.'); return;
      }
      const { data: ok, error: errorConfirmacion } = await supabase.rpc('confirmar_cambio_password');
      if (errorConfirmacion || ok !== true) { setError('No se pudo confirmar el cambio. Intenta con una contraseña distinta.'); return; }
      setPassword(''); setConfirmacion(''); onDone();
    } catch { setError('No se pudo guardar la contraseña. Intenta de nuevo.'); }
    finally { setOcupado(false); }
  };
  const cerrarSesion = async () => {
    setOcupado(true); setError('');
    try { const { error: errorSalida } = await supabase.auth.signOut(); if (errorSalida) setError('No se pudo cerrar sesión. Intenta de nuevo.'); }
    catch { setError('No se pudo cerrar sesión. Intenta de nuevo.'); }
    finally { setOcupado(false); }
  };
  const campo = 'w-full h-11 px-4 pr-11 border border-rule rounded-lg text-sm text-ink placeholder:text-ink-faint focus:outline-none focus:border-brand focus:ring-2 focus:ring-brand-soft transition';
  return (
    <div className="min-h-screen bg-bg flex items-center justify-center px-4 py-8" style={{ fontFamily: "'Manrope', sans-serif" }}>
      <div className="w-full max-w-[420px]">
        <div className="flex items-center justify-center gap-3 mb-8"><div className="w-12 h-12 rounded-[10px] bg-gradient-to-br from-[#0EA5E9] to-brand flex items-center justify-center shadow-md"><FileText className="w-6 h-6 text-white" /></div><span className="text-2xl font-bold text-ink">Cotizador</span></div>
        <div className="bg-white rounded-hero shadow-lg border border-rule-soft p-6 sm:p-8">
          <div className="flex items-center gap-2 mb-1"><KeyRound className="w-5 h-5 text-brand" /><h2 className="text-lg font-bold text-ink">Define tu contraseña</h2></div>
          <p className="text-sm text-ink-soft mb-6 leading-relaxed">Entraste con una contraseña temporal. Para continuar, define una contraseña propia.</p>
          {error && <div role="alert" className="mb-4 p-3 bg-bad-soft border border-bad/20 rounded-lg text-sm text-bad">{error}</div>}
          <form onSubmit={guardar} className="space-y-4">
            <div><label htmlFor="password-propia" className="block text-xs font-semibold text-ink-soft uppercase tracking-wide mb-1.5">Nueva contraseña</label><div className="relative"><input id="password-propia" type={visible ? 'text' : 'password'} value={password} disabled={ocupado} onChange={evento => setPassword(evento.target.value)} required minLength={8} autoComplete="new-password" placeholder="Mín. 8 caracteres" className={campo} /><button type="button" disabled={ocupado} aria-label={visible ? 'Ocultar nueva contraseña' : 'Mostrar nueva contraseña'} onClick={() => setVisible(!visible)} className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-soft hover:text-ink">{visible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}</button></div></div>
            <div><label htmlFor="password-confirmacion" className="block text-xs font-semibold text-ink-soft uppercase tracking-wide mb-1.5">Confirmar contraseña</label><div className="relative"><input id="password-confirmacion" type={confirmacionVisible ? 'text' : 'password'} value={confirmacion} disabled={ocupado} onChange={evento => setConfirmacion(evento.target.value)} required minLength={8} autoComplete="new-password" placeholder="Repite tu contraseña" className={campo} /><button type="button" disabled={ocupado} aria-label={confirmacionVisible ? 'Ocultar confirmación' : 'Mostrar confirmación'} onClick={() => setConfirmacionVisible(!confirmacionVisible)} className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-soft hover:text-ink">{confirmacionVisible ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}</button></div></div>
            <button type="submit" disabled={ocupado} className="w-full h-11 bg-brand text-white font-semibold text-sm rounded-lg hover:bg-brand-deep disabled:opacity-60 flex items-center justify-center gap-2">{ocupado && <Loader2 className="w-4 h-4 animate-spin" />}Guardar y continuar</button>
          </form>
          <button disabled={ocupado} onClick={() => void cerrarSesion()} className="mt-5 w-full text-center text-sm font-semibold text-brand hover:underline disabled:opacity-60">Cerrar sesión</button>
        </div>
      </div>
    </div>
  );
}
