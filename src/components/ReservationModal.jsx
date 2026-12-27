import React, { useState, useEffect, useRef } from 'react';
import { X, CalendarDays, Clock, Users, User, Sparkles, CheckCircle, ChevronDown, Mail } from 'lucide-react';
import { trackConversion } from '../utils/analytics';
import { API_BASE_URL } from '../config/api';

const BACKEND_URL = API_BASE_URL;

const ATTEMPT_KEY = 'thai-thai-reservation-attempt-v1';

function ReservationHelp({ checkFirst = false }) {
  const message = checkFirst
    ? 'Hola, intenté reservar una mesa en Thai Thai. ¿Pueden revisar si ya se registró mi reserva antes de hacer otra?'
    : 'Hola, necesito ayuda para consultar horarios y reservar una mesa en Thai Thai.';
  return (
    <a
      href={`https://wa.me/529999317457?text=${encodeURIComponent(message)}`}
      target="_blank"
      rel="noopener noreferrer"
      className="flex items-center justify-center min-h-11 rounded-xl border border-emerald-400/50 px-3 py-2 text-sm font-semibold text-emerald-300 hover:bg-emerald-500/10"
    >
      Consultar por WhatsApp
    </a>
  );
}

// This marker prevents a blind resend after a lost response or page reload.
// Its opaque key recovers the durable server claim. Never store contact data.
const readAttempt = () => {
  try {
    const raw = window.localStorage.getItem(ATTEMPT_KEY);
    if (raw === null) return null;
    const saved = JSON.parse(raw);
    if (typeof saved.attemptKey === 'string' && /^[A-Za-z0-9_-]{32,128}$/.test(saved.attemptKey)) {
      return { status: 'uncertain', attemptKey: saved.attemptKey, guestsCount: saved.guestsCount, hasSpecialOccasion: saved.hasSpecialOccasion };
    }
    return { status: 'uncertain' };
  } catch {
    return { status: 'uncertain' };
  }
};


const requestJson = async (url, options) => {
  const controller = new AbortController();
  let timer;
  try {
    return await Promise.race([
      (async () => {
        const response = await fetch(url, { ...options, signal: controller.signal });
        return { response, result: await response.json() };
      })(),
      new Promise((_, reject) => {
        timer = setTimeout(() => { controller.abort(); reject(new Error('Response timeout')); }, 25000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
};

const isConfirmed = (response, result) => response.ok && result.status === 'success' &&
  result.persisted === true && result.confirmed === true && result.confirmation_status === 'confirmed' &&
  typeof result.confirmed_at === 'string' && !!result.confirmed_at &&
  typeof result.reservation_id === 'string' && !!result.reservation_id.trim() &&
  typeof result.reservation?.name === 'string' && !!result.reservation.name.trim() &&
  /^\d{4}-\d{2}-\d{2}$/.test(result.reservation?.date || '') &&
  /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(result.reservation?.time || '') &&
  /^(?:[2-9]|1[0-5]|15\+)$/.test(result.reservation?.guests || '');

const reservationDate = (date) => new Intl.DateTimeFormat('es-MX', {
  day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Mexico_City',
}).format(new Date(`${date}T12:00:00-06:00`));

const todayInMerida = () => {
  const parts = new Intl.DateTimeFormat('en-US', {
    year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'America/Mexico_City',
  }).formatToParts(new Date());
  const value = (type) => parts.find((part) => part.type === type).value;
  return `${value('year')}-${value('month')}-${value('day')}`;
};

const serverTime = (hours) => Date.parse(hours.server_now) + Math.max(0, performance.now() - hours.fetchedAt);

const reservationClock = (hours) => {
  const now = new Date(serverTime(hours));
  const parts = new Intl.DateTimeFormat('en-US', {
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    hourCycle: 'h23', timeZone: hours.timezone,
  }).formatToParts(now);
  const part = (type) => parts.find((value) => value.type === type).value;
  return { date: `${part('year')}-${part('month')}-${part('day')}`, time: `${part('hour')}:${part('minute')}` };
};

const reservationWindows = (hours, date) => {
  if (!hours || !/^\d{4}-\d{2}-\d{2}$/.test(date) || hours.closed_dates?.includes(date)) return [];
  const day = new Date(`${date}T12:00:00Z`);
  if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== date) return [];
  return hours.weekly[String((day.getUTCDay() + 6) % 7)] || [];
};

const SLOT_MINUTES = 15;
const reservationOptions = (hours, date, clock) => {
  if (!clock || date < clock.date) return [];
  const times = new Set();
  const toMinutes = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
  for (const { start, last } of reservationWindows(hours, date)) {
    for (let n = toMinutes(start); n <= toMinutes(last); n += SLOT_MINUTES) {
      const time = `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
      if (date !== clock.date || time > clock.time) times.add(time);
    }
  }
  return [...times].sort();
};

const displayTime = (time) => {
  const hour = Number(time.slice(0, 2));
  return `${hour % 12 || 12}:${time.slice(3)} ${hour < 12 ? 'a. m.' : 'p. m.'}`;
};

const reservationTimeError = (hours, date, time) => {
  if (!hours) return 'No pudimos consultar los horarios de reserva. Intenta más tarde.';
  const clock = reservationClock(hours);
  if (!date || date < clock.date) return 'Selecciona una fecha vigente';
  if (hours.closed_dates?.includes(date)) return 'Cerrado por día festivo. Elige otra fecha.';
  const windows = reservationWindows(hours, date);
  if (!windows.length) return 'No hay horarios de reserva para ese día. Elige otra fecha.';
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time) ||
      !windows.some((window) => window.start <= time && time <= window.last)) {
    return 'Elige una hora dentro de los horarios de reserva de ese día';
  }
  if (date === clock.date && time <= clock.time) return 'Esa hora ya pasó. Elige una hora posterior o una nueva fecha';
  return '';
};

const COUNTRIES = [
  { flag: '🇲🇽', name: 'México',               code: '52'  },
  { flag: '🇺🇸', name: 'Estados Unidos',        code: '1'   },
  { flag: '🇨🇦', name: 'Canadá',                code: '1'   },
  { flag: '🇪🇸', name: 'España',                code: '34'  },
  { flag: '🇫🇷', name: 'Francia',               code: '33'  },
  { flag: '🇬🇧', name: 'Reino Unido',           code: '44'  },
  { flag: '🇩🇪', name: 'Alemania',              code: '49'  },
  { flag: '🇮🇹', name: 'Italia',                code: '39'  },
  { flag: '🇳🇱', name: 'Países Bajos',          code: '31'  },
  { flag: '🇧🇪', name: 'Bélgica',               code: '32'  },
  { flag: '🇨🇭', name: 'Suiza',                 code: '41'  },
  { flag: '🇦🇹', name: 'Austria',               code: '43'  },
  { flag: '🇵🇹', name: 'Portugal',              code: '351' },
  { flag: '🇸🇪', name: 'Suecia',                code: '46'  },
  { flag: '🇳🇴', name: 'Noruega',               code: '47'  },
  { flag: '🇩🇰', name: 'Dinamarca',             code: '45'  },
  { flag: '🇫🇮', name: 'Finlandia',             code: '358' },
  { flag: '🇦🇷', name: 'Argentina',             code: '54'  },
  { flag: '🇨🇴', name: 'Colombia',              code: '57'  },
  { flag: '🇨🇱', name: 'Chile',                 code: '56'  },
  { flag: '🇵🇪', name: 'Perú',                  code: '51'  },
  { flag: '🇧🇷', name: 'Brasil',                code: '55'  },
  { flag: '🇻🇪', name: 'Venezuela',             code: '58'  },
  { flag: '🇪🇨', name: 'Ecuador',               code: '593' },
  { flag: '🇺🇾', name: 'Uruguay',               code: '598' },
  { flag: '🇨🇷', name: 'Costa Rica',            code: '506' },
  { flag: '🇵🇦', name: 'Panamá',                code: '507' },
  { flag: '🇬🇹', name: 'Guatemala',             code: '502' },
  { flag: '🇨🇺', name: 'Cuba',                  code: '53'  },
  { flag: '🇩🇴', name: 'Rep. Dominicana',       code: '1'   },
  { flag: '🇵🇷', name: 'Puerto Rico',           code: '1'   },
  { flag: '🇦🇺', name: 'Australia',             code: '61'  },
  { flag: '🇳🇿', name: 'Nueva Zelanda',         code: '64'  },
  { flag: '🇯🇵', name: 'Japón',                 code: '81'  },
  { flag: '🇨🇳', name: 'China',                 code: '86'  },
  { flag: '🇰🇷', name: 'Corea del Sur',         code: '82'  },
  { flag: '🇮🇳', name: 'India',                 code: '91'  },
  { flag: '🇸🇬', name: 'Singapur',              code: '65'  },
  { flag: '🇹🇭', name: 'Tailandia',             code: '66'  },
  { flag: '🇵🇭', name: 'Filipinas',             code: '63'  },
  { flag: '🇮🇱', name: 'Israel',                code: '972' },
  { flag: '🇦🇪', name: 'Emiratos Árabes',       code: '971' },
];

const occasions = [
  'Cumpleaños',
  'Aniversario',
  'Reunión familiar',
  'Cita romántica',
  'Otro',
];

const validatePhone = (digits, countryCode) => {
  if (digits.length === 0) return '';
  if (countryCode === '52') {
    return digits.length === 10 ? '' : 'Agrega tu número a 10 dígitos';
  }
  return (digits.length < 9 || digits.length > 15) ? 'Ingresa entre 9 y 15 dígitos' : '';
};

const initialState = {
  name: '',
  email: '',
  country: COUNTRIES.find((country) => country.code === '52'),
  phone: '',
  date: '',
  time: '',
  guests: '2',
  occasion: '',
};

export default function ReservationModal({ isOpen, onClose }) {
  const [form, setForm] = useState(initialState);
  const [phoneError, setPhoneError] = useState('');
  const [attempt, setAttempt] = useState(readAttempt);
  const [submitError, setSubmitError] = useState('');
  const [hours, setHours] = useState(null);
  const [hoursError, setHoursError] = useState('');
  const [hoursRetry, setHoursRetry] = useState(0);
  const [, refreshClock] = useState(0);
  const inFlightRef = useRef(false);
  const [loading, setLoading] = useState(false);
  const [countryOpen, setCountryOpen] = useState(false);
  const countryRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setHours(null);
    setHoursError('');
    requestJson(`${BACKEND_URL}/reservations/hours`, { method: 'GET' })
      .then(({ response, result }) => {
        if (!response.ok || result.version !== 1 || result.timezone !== 'America/Mexico_City' ||
            !Number.isFinite(Date.parse(result.server_now)) ||
            (result.closed_dates !== undefined && (!Array.isArray(result.closed_dates) ||
              !result.closed_dates.every((day) => typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day)))) ||
            !Array.from({ length: 7 }, (_, day) => String(day)).every((day) =>
              Array.isArray(result.weekly?.[day]) && result.weekly[day].every((window) =>
                ['start', 'last'].every((key) => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(window[key] || '')) &&
                window.start <= window.last))) throw new Error('Reservation hours unavailable');
        if (!cancelled) setHours({ ...result, fetchedAt: performance.now() });
      })
      .catch(() => {
        if (!cancelled) setHoursError('No pudimos cargar los horarios.');
      });
    return () => { cancelled = true; };
  }, [isOpen, hoursRetry]);

  // Mantener la lista al día mientras el formulario está abierto, sin consultar de nuevo el servidor.
  useEffect(() => {
    if (!isOpen || !hours || !form.date) return;
    let timer;
    const schedule = () => {
      window.clearTimeout(timer);
      const interval = SLOT_MINUTES * 60 * 1000;
      timer = window.setTimeout(refresh, interval - serverTime(hours) % interval + 10);
    };
    const refresh = () => {
      refreshClock((v) => v + 1);
      schedule();
    };
    schedule();
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [isOpen, hours, form.date]);

  // Cerrar dropdown de país al hacer clic afuera
  useEffect(() => {
    const handler = (e) => {
      if (countryRef.current && !countryRef.current.contains(e.target)) {
        setCountryOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
      if (!inFlightRef.current) {
        const saved = readAttempt();
        setAttempt(saved);
        if (saved?.attemptKey) verifyAttempt(saved);
      }
    } else {
      document.body.style.overflow = '';
    }
    return () => { document.body.style.overflow = ''; };
  }, [isOpen]);

  const handleChange = (field) => (e) => {
    if (field === 'date') {
      const date = e.target.value;
      const time = form.time && !reservationTimeError(hours, date, form.time) ? form.time : '';
      setForm((prev) => ({ ...prev, date, time }));
      return;
    }
    if (field === 'phone') {
      const digits = e.target.value.replace(/\D/g, '');
      setForm((prev) => ({ ...prev, phone: digits }));
      setPhoneError(validatePhone(digits, form.country.code));
      return;
    }
    setForm((prev) => ({ ...prev, [field]: e.target.value }));
  };

  const fullPhone = `${form.country.code}${form.phone}`;

  const acknowledge = (result, pending) => {
    const accepted = {
      status: 'confirmed', reservationId: result.reservation_id, attemptKey: pending.attemptKey,
      guestsCount: pending.guestsCount, hasSpecialOccasion: pending.hasSpecialOccasion,
      reservation: result.reservation,
      customerEmailSent: result.notifications?.customer_email === 'accepted',
    };
    setAttempt(accepted);
    setSubmitError('');
    try {
      window.localStorage.setItem(ATTEMPT_KEY, JSON.stringify({
        status: 'verified', attemptKey: pending.attemptKey, reservationId: result.reservation_id,
        guestsCount: pending.guestsCount, hasSpecialOccasion: pending.hasSpecialOccasion,
      }));
    } catch { /* A storage failure cannot undo durable confirmation. */ }

    // Mark before analytics to avoid a second emission on recovery or reload.
    try {
      const conversionKey = `thai-thai-reservation-conversion-v1:${result.reservation_id}`;
      if (window.localStorage.getItem(conversionKey)) return;
      window.localStorage.setItem(conversionKey, 'recorded');
      Promise.resolve(trackConversion('reserva_completada', {
        reservation_id: result.reservation_id,
        numero_personas: pending.guestsCount || parseInt(form.guests) || 2,
        tiene_ocasion_especial: pending.hasSpecialOccasion ?? !!form.occasion,
        value: 855,
      })).catch(() => {});
    } catch { /* Confirmation remains valid even if analytics is unavailable. */ }
  };

  const recoverAttempt = async (pending) => {
    if (!pending.attemptKey) return;
    try {
      const { response, result } = await requestJson(`${BACKEND_URL}/reservations/status`, {
        method: 'GET', headers: { 'Idempotency-Key': pending.attemptKey },
      });
      if (isConfirmed(response, result)) {
        acknowledge(result, pending);
      } else if ((response.status === 404 && result.status === 'not_found' ||
                  response.ok && result.status === 'pending') && result.retry_safe_with_same_key === true &&
                 pending.status !== 'confirmed') {
        setAttempt({ status: 'retry_ready', attemptKey: pending.attemptKey });
        setSubmitError('Puedes continuar con los mismos datos. Conservaremos este intento para evitar duplicados.');
      } else {
        throw new Error('Status unavailable');
      }
    } catch {
      setAttempt(pending);
    }
  };

  const verifyAttempt = async (pending) => {
    if (inFlightRef.current || !pending?.attemptKey) return;
    inFlightRef.current = true;
    setLoading(true);
    try { await recoverAttempt(pending); }
    finally { inFlightRef.current = false; setLoading(false); }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (inFlightRef.current) return;
    const saved = readAttempt();
    if (saved && (!attempt || saved.attemptKey !== attempt.attemptKey)) {
      setAttempt(saved);
      if (saved.attemptKey) await verifyAttempt(saved);
      return;
    }
    if (attempt && attempt.status !== 'retry_ready') return;
    const err = validatePhone(form.phone, form.country.code);
    if (err) { setPhoneError(err); return; }
    const timeError = reservationTimeError(hours, form.date, form.time);
    if (timeError) { setSubmitError(timeError); return; }

    inFlightRef.current = true;
    setSubmitError('');
    let pending;
    try {
      const attemptKey = attempt?.attemptKey || crypto.randomUUID();
      pending = { status: 'uncertain', attemptKey, startedAt: new Date().toISOString(),
        guestsCount: parseInt(form.guests) || 2, hasSpecialOccasion: !!form.occasion };
      // Recovery stores only an opaque key, never contact data or the form payload.
      const marker = JSON.stringify(pending);
      window.localStorage.setItem(ATTEMPT_KEY, marker);
      if (window.localStorage.getItem(ATTEMPT_KEY) !== marker) {
        throw new Error('Reservation attempt was not saved');
      }
    } catch {
      setAttempt({ status: 'storage_unavailable' });
      inFlightRef.current = false;
      return;
    }
    setAttempt(pending);
    setLoading(true);
    try {
      const { response, result } = await requestJson(`${BACKEND_URL}/reservations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': pending.attemptKey },
        body: JSON.stringify({
          name: form.name, email: form.email, phone: `+${fullPhone}`,
          date: form.date, time: form.time, guests: form.guests,
          occasion: form.occasion || null,
        }),
      });
      if (response.status === 422) {
        setAttempt({ status: 'retry_ready', attemptKey: pending.attemptKey });
        setSubmitError(typeof result.detail === 'string' ? result.detail : 'Revisa la fecha, hora y número de personas de tu reserva.');
        return;
      }
      if (!isConfirmed(response, result)) throw new Error('Confirmation not acknowledged');
      acknowledge(result, pending);
    } catch {
      // A lost response is resolved by a read, never by a blind second POST.
      await recoverAttempt(pending);
    } finally {
      inFlightRef.current = false;
      setLoading(false);
    }
  };

  const handleClose = () => {
    if (attempt?.status === 'confirmed' && !inFlightRef.current) {
      try {
        window.localStorage.removeItem(ATTEMPT_KEY);
        setAttempt(null);
        setForm(initialState);
        setPhoneError('');
        setSubmitError('');
      } catch { /* Retain the recovery marker if this browser cannot clear it. */ }
    }
    onClose();
  };

  if (!isOpen) return null;

  const clock = hours ? reservationClock(hours) : null;
  const closedDate = hours?.closed_dates?.includes(form.date) === true;
  const windows = reservationWindows(hours, form.date);
  const options = reservationOptions(hours, form.date, clock);
  const selectedTime = options.includes(form.time) ? form.time : '';
  const timeHint = !form.date ? 'Elige la fecha' : hoursError ? 'Sin información' :
    !hours ? 'Cargando…' : !options.length ? 'Sin horarios' : 'Elige la hora';

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-2 sm:p-4 bg-black/80 backdrop-blur-md"
      onClick={(e) => e.target === e.currentTarget && handleClose()}
    >
      <div role="dialog" aria-label="Reserva tu mesa" className="reservation-panel bg-zinc-900 border border-white/10 rounded-3xl sm:rounded-[2rem] w-full max-w-md min-w-0 max-h-full overflow-y-auto overscroll-contain shadow-2xl shadow-black/50 animate-fade-up">
        {/* Header */}
        {!attempt || attempt.status === 'retry_ready' ? <div className="sticky top-0 z-10 flex justify-between items-center px-4 py-3 sm:px-6 sm:py-5 border-b border-white/6 bg-zinc-950">
          <div>
            <p className="text-orange-400 font-bold text-[10px] uppercase tracking-widest mb-1">¿Festejas algo especial?</p>
            <h3 className="font-display text-xl sm:text-2xl text-white">Reserva tu mesa</h3>
          </div>
          <button
            onClick={handleClose}
            className="shrink-0 flex items-center justify-center min-w-11 min-h-11 text-slate-400 hover:text-white hover:bg-white/10 p-2 rounded-xl transition-all"
            aria-label="Cerrar"
          >
            <X size={22} />
          </button>
        </div> : null}

        {loading && attempt?.status !== 'confirmed' ? (
          <div role="status" className="p-8 text-center space-y-4 text-slate-300">
            <p className="font-display text-xl text-white">Confirmando tu reserva...</p>
            <p className="text-sm">Puedes cerrar esta ventana y volver para consultar el resultado.</p>
            <button type="button" onClick={handleClose} className="text-orange-400 underline">Cerrar</button>
          </div>
        ) : attempt?.status === 'confirmed' ? (
          <div role="status" className="p-8 flex flex-col items-center justify-center gap-4 text-center">
            <div className="w-16 h-16 rounded-full bg-emerald-600/15 flex items-center justify-center">
              <CheckCircle size={36} className="text-emerald-400" />
            </div>
            <h4 className="font-display text-2xl text-white">¡Tu reserva está confirmada!</h4>
            <dl className="w-full rounded-2xl bg-zinc-950/60 p-5 text-left space-y-3 text-sm">
              {[
                ['Nombre', attempt.reservation.name],
                ['Fecha', reservationDate(attempt.reservation.date)],
                ['Hora', attempt.reservation.time],
                ['Personas', attempt.reservation.guests === '15+' ? '15 o más personas' : `${attempt.reservation.guests} personas`],
              ].map(([label, value]) => (
                <div key={label} className="flex justify-between items-start gap-4">
                  <dt className="text-slate-400">{label}</dt>
                  <dd className="text-white text-right break-words min-w-0">{value}</dd>
                </div>
              ))}
            </dl>
            <p className="text-slate-300 text-sm">{attempt.customerEmailSent
              ? 'Te enviamos los detalles a tu correo. ¡Te esperamos en Thai Thai!'
              : '¡Te esperamos en Thai Thai!'}</p>
            <button type="button" onClick={handleClose} className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-3 rounded-xl transition-colors">Cerrar</button>
          </div>
        ) : attempt?.status === 'storage_unavailable' ? (
          <div role="alert" className="p-8 text-center space-y-4">
            <h4 className="font-display text-xl text-white">La reserva no se envió</h4>
            <p className="text-slate-300 text-sm">Tu navegador no pudo guardar el intento. Podemos ayudarte a reservar por WhatsApp.</p>
            <ReservationHelp />
            <button type="button" onClick={handleClose} className="text-orange-400 underline">Cerrar</button>
          </div>
        ) : attempt && attempt.status !== 'retry_ready' ? (
          <div role="alert" className="p-8 text-center space-y-4">
            <h4 className="font-display text-xl text-white">No pudimos confirmar tu reserva</h4>
            <p className="text-slate-300 text-sm">{attempt.attemptKey
              ? 'Tu solicitud podría estar registrada. Consulta su estado antes de hacer otra reserva.'
              : 'Este navegador no permite comprobar si hay una reserva previa. Escríbenos para verificarla o reservar tu mesa.'}</p>
            {attempt.attemptKey && (
              <button type="button" onClick={() => verifyAttempt(attempt)}
                className="w-full min-h-11 rounded-xl bg-orange-400 text-zinc-950 text-sm font-bold">
                Consultar estado
              </button>
            )}
            <ReservationHelp checkFirst />
            <button type="button" onClick={handleClose} className="text-orange-400 underline">Cerrar</button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-4 space-y-3 sm:p-6 sm:space-y-4">
            {/* 1. Nombre */}
            <div className="relative">
              <User size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                required
                type="text"
                placeholder="Nombre completo"
                value={form.name}
                onChange={handleChange('name')}
                className="w-full bg-zinc-950 border border-white/8 hover:border-white/15 focus:border-orange-600/50 rounded-xl pl-11 pr-4 py-4 text-white placeholder-slate-500 outline-none transition-colors text-sm"
              />
            </div>

            {/* 2. Email */}
            <div>
              <div className="relative">
                <Mail size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" />
                <input
                  required
                  type="email"
                  placeholder="Correo electrónico"
                  value={form.email}
                  onChange={handleChange('email')}
                  className="w-full bg-zinc-950 border border-white/8 hover:border-white/15 focus:border-orange-600/50 rounded-xl pl-11 pr-4 py-4 text-white placeholder-slate-500 outline-none transition-colors text-sm"
                />
              </div>
              <p className="text-slate-500 text-xs mt-1.5 pl-1">Deja un correo de contacto para tu solicitud</p>
            </div>

            {/* 3. Teléfono con selector de país */}
            <div>
              <div className={`flex bg-zinc-950 border rounded-xl overflow-visible transition-colors ${phoneError ? 'border-red-500/60' : 'border-white/8 hover:border-white/15 focus-within:border-orange-600/50'}`}>
                {/* Dropdown personalizado de país */}
                <div ref={countryRef} className="relative shrink-0">
                  <button
                    type="button"
                    onClick={() => setCountryOpen((o) => !o)}
                    aria-label={`Código de país +${form.country.code}, ${form.country.name}`}
                    aria-expanded={countryOpen}
                    className="flex items-center gap-1.5 px-2 py-3 sm:px-3 sm:py-4 sm:min-w-[110px] text-white text-sm border-r border-white/8 hover:bg-white/5 transition-colors rounded-l-xl"
                  >
                    <span className="text-base leading-none">
                      {form.country.flag}
                    </span>
                    <span className="font-semibold text-white">
                      +{form.country.code}
                    </span>
                    <ChevronDown size={12} className={`text-slate-400 ml-auto transition-transform ${countryOpen ? 'rotate-180' : ''}`} />
                  </button>

                  {/* Lista desplegable */}
                  {countryOpen && (
                    <div className="absolute left-0 top-full mt-1 z-[1] w-64 max-w-[calc(100vw-3.5rem)] bg-zinc-800 border border-white/10 rounded-xl shadow-2xl overflow-y-auto max-h-60">
                      {COUNTRIES.map((c) => (
                        <button
                          key={c.name}
                          type="button"
                          aria-pressed={form.country === c}
                          onClick={() => {
                            setForm((prev) => ({ ...prev, country: c }));
                            setPhoneError(validatePhone(form.phone, c.code));
                            setCountryOpen(false);
                          }}
                          className={`w-full flex items-center gap-3 px-4 py-2.5 text-sm text-left hover:bg-white/10 transition-colors ${form.country === c ? 'bg-orange-600/20 text-orange-300' : 'text-white'}`}
                        >
                          <span className="text-base">{c.flag}</span>
                          <span className="flex-1 truncate">{c.name}</span>
                          <span className="text-slate-400 text-xs shrink-0">+{c.code}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Campo número */}
                <input
                  required
                  type="tel"
                  inputMode="numeric"
                  placeholder="Teléfono"
                  aria-label="Número de teléfono"
                  value={form.phone}
                  onChange={handleChange('phone')}
                  maxLength={15}
                  className="flex-1 min-w-0 bg-transparent px-2 sm:px-4 py-4 text-white placeholder-slate-500 outline-none text-sm"
                />
              </div>
              {phoneError ? (
                <p className="text-red-400 text-xs mt-1.5 pl-1">{phoneError}</p>
              ) : (
                <p className="text-slate-500 text-xs mt-1.5 pl-1">
                  {form.country.code === '52' ? 'Agrega tu número a 10 dígitos' : 'Ingresa tu número de teléfono'}
                </p>
              )}
            </div>

            {/* 3 & 4. Fecha y Hora */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="reservation-schedule relative min-w-0">
                <CalendarDays size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" />
                <span className="absolute left-10 top-1/2 -translate-y-1/2 text-sm text-slate-300 pointer-events-none sm:sr-only">Fecha</span>
                <input
                  required
                  type="date"
                  value={form.date}
                  onChange={handleChange('date')}
                  min={clock?.date || todayInMerida()}
                  className="w-full bg-zinc-950 border border-white/8 hover:border-white/15 focus:border-orange-600/50 rounded-xl pl-11 pr-3 py-4 text-white outline-none transition-colors text-sm"
                />
              </label>
              <label className="reservation-schedule relative min-w-0">
                <Clock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" />
                <span className="absolute left-10 top-1/2 -translate-y-1/2 text-sm text-slate-300 pointer-events-none sm:sr-only">Hora</span>
                <select
                  required
                  aria-label="Hora"
                  disabled={!options.length}
                  value={selectedTime}
                  onChange={handleChange('time')}
                  className="w-full appearance-none cursor-pointer disabled:cursor-default bg-zinc-950 border border-white/8 hover:border-white/15 focus:border-orange-600/50 rounded-xl pl-10 pr-6 py-4 text-white disabled:text-slate-400 outline-none transition-colors text-sm"
                >
                  <option value="" disabled>{timeHint}</option>
                  {options.map((time) => <option key={time} value={time}>{displayTime(time)}</option>)}
                </select>
                <ChevronDown aria-hidden="true" size={15} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              </label>
            </div>
            {hoursError && (
              <div role="alert" className="rounded-xl border border-amber-300/30 bg-amber-300/5 p-3 space-y-2">
                <p className="text-sm text-amber-200">{hoursError}</p>
                <button type="button" onClick={() => {
                  setHoursError('');
                  setHoursRetry((count) => count + 1);
                }} className="w-full min-h-11 rounded-xl bg-orange-400 text-zinc-950 text-sm font-bold">
                  Volver a consultar horarios
                </button>
                <ReservationHelp />
              </div>
            )}
            {hoursRetry > 0 && !hours && !hoursError && <p role="status" className="text-sm text-slate-300">Consultando horarios…</p>}
            {form.date && hours && <p role="status" className="text-slate-500 text-xs pl-1">{options.length
              ? `Horarios de reserva: ${windows.map((window) => `${displayTime(window.start)} – ${displayTime(window.last)}`).join(', ')}`
              : closedDate ? 'Cerrado por día festivo. Elige otra fecha.' : 'No quedan horarios para ese día. Elige otra fecha.'}</p>}

            {/* 5. Número de personas */}
            <div className="relative">
              <Users size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" />
              <select
                aria-label="Número de personas"
                value={form.guests}
                onChange={handleChange('guests')}
                className="w-full bg-zinc-950 border border-white/8 hover:border-white/15 focus:border-orange-600/50 rounded-xl pl-11 pr-4 py-4 text-white outline-none transition-colors text-sm appearance-none cursor-pointer"
              >
                {Array.from({ length: 14 }, (_, i) => i + 2).map((n) => (
                  <option key={n} value={n}>{n} personas</option>
                ))}
                <option value="15+">15 o más personas</option>
              </select>
            </div>

            {/* 6. Ocasión (opcional) */}
            <div className="relative">
              <Sparkles size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" />
              <select
                aria-label="Ocasión (opcional)"
                value={form.occasion}
                onChange={handleChange('occasion')}
                className="w-full bg-zinc-950 border border-white/8 hover:border-white/15 focus:border-orange-600/50 rounded-xl pl-11 pr-4 py-4 text-white outline-none transition-colors text-sm appearance-none cursor-pointer"
              >
                <option value="" disabled>Ocasión (opcional)</option>
                {occasions.map((o) => (
                  <option key={o} value={o}>{o}</option>
                ))}
              </select>
            </div>

            {submitError && <p role="status" className="text-amber-300 text-sm">{submitError}</p>}
            {/* Submit */}
            <button
              type="submit"
              disabled={loading || !selectedTime}
              className="w-full bg-emerald-600 hover:bg-emerald-500 active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed text-white font-black py-4 rounded-xl flex items-center justify-center gap-3 uppercase text-xs tracking-widest transition-all duration-300 shadow-lg shadow-emerald-900/30 mt-2"
            >
              {loading ? 'Enviando...' : 'Solicitar reserva'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
