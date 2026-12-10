'use client';

import { useEffect, useRef, useState } from 'react';
import { ATTEND_MODES, EVENT, GENDERS, VENUE_TBA, withBarangay, YES_NO } from '@/lib/config';
import type { AttendeeInput, FieldErrors, RegistrationInput } from '@/lib/types';
import { attendeeIsBlank, MSG, validateAll, validateStep1, validateStep2 } from '@/lib/validation';
import { Alert, ArrowLeft, ArrowRight, Building, Check, Info, Mail, MapPin, Shield, Users } from '../Icons';
import { ChoiceGroup, CitySelect, fieldId, TextField } from './Fields';
import LaunchPass, { CopyRef } from './LaunchPass';

const DRAFT_KEY = 'wep-ol-draft-v1';
const blankAttendee = (): AttendeeInput => ({ name: '', contact: '', gender: '', pwd: '' });
const initialData = (): RegistrationInput => ({
  consent: '',
  city: '',
  barangay: '',
  hallAddress: '',
  brgyContact: '',
  brgyEmail: '',
  chairperson: '',
  focalPerson: '',
  focalContact: '',
  focalEmail: '',
  willAttend: '',
  mode: '',
  attendees: [blankAttendee(), blankAttendee()],
  website: '',
});

/** Onsite seats, from the limit set in the dashboard (null when there is no limit or it is unknown). */
interface Availability {
  onsite: { limit: number | null; left: number | null; full: boolean } | null;
  onlineLinkReady: boolean;
}

/** How many attendees may register onsite in this response (2, or fewer when seats are running out). */
const onsiteMax = (a: Availability | null) => (a?.onsite?.left == null ? EVENT.maxAttendees : Math.min(EVENT.maxAttendees, a.onsite.left));

const CONSENT_OPTIONS = [
  { value: 'Agree', fil: 'Sumasang-ayon', en: 'Agree' },
  { value: 'Not Agree', fil: 'Hindi sumasang-ayon', en: 'Not Agree' },
] as const;

type Status = 'idle' | 'submitting' | 'done';

export default function RegistrationForm() {
  const [data, setData] = useState<RegistrationInput>(initialData);
  const [step, setStep] = useState<1 | 2>(1);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [attempted, setAttempted] = useState<{ 1: boolean; 2: boolean }>({ 1: false, 2: false });
  const [status, setStatus] = useState<Status>('idle');
  const [serverError, setServerError] = useState('');
  const [result, setResult] = useState<{ ref: string; data: RegistrationInput; emailed: boolean; onlineLink: string } | null>(null);
  const [avail, setAvail] = useState<Availability | null>(null);
  const cardRef = useRef<HTMLElement>(null);
  const loaded = useRef(false);

  // Keep an in-progress draft for this browser tab only (sessionStorage clears when the tab closes,
  // which matters on shared barangay computers).
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(DRAFT_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as Partial<RegistrationInput>;
        setData((d) => ({
          ...d,
          ...saved,
          attendees: [0, 1].map((i) => ({ ...blankAttendee(), ...(saved.attendees?.[i] ?? {}) })),
          website: '',
        }));
      }
    } catch {
      /* storage unavailable — start fresh */
    }
    loaded.current = true;
  }, []);

  useEffect(() => {
    if (!loaded.current || status === 'done') return;
    const t = window.setTimeout(() => {
      try {
        sessionStorage.setItem(DRAFT_KEY, JSON.stringify(data));
      } catch {
        /* ignore */
      }
    }, 300);
    return () => window.clearTimeout(t);
  }, [data, status]);

  // Whether onsite seats are left (the limit is set in the dashboard).
  const loadAvailability = async () => {
    try {
      const res = await fetch('/api/availability', { cache: 'no-store' });
      if (res.ok) setAvail((await res.json()) as Availability);
    } catch {
      /* offline: both choices stay open; the server checks the limit on submit */
    }
  };
  useEffect(() => {
    void loadAvailability();
  }, []);

  const onsiteFull = Boolean(avail?.onsite?.full);
  const maxOnsite = onsiteMax(avail);
  /** Step 1 checks, plus the onsite seats. */
  const checkStep1 = (d: RegistrationInput) => {
    const e = validateStep1(d);
    if (!e.mode && d.willAttend === 'Yes' && d.mode === 'Onsite' && onsiteFull) e.mode = MSG.onsiteFull;
    return e;
  };

  // Once a step has been attempted, re-check it as the user types.
  useEffect(() => {
    if (attempted[step]) setErrors(step === 1 ? checkStep1(data) : validateStep2(data));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, step, attempted, avail]);

  // When onsite fills up while the form is open, a draft that chose Onsite has to choose again.
  useEffect(() => {
    if (onsiteFull && data.mode === 'Onsite') setData((d) => ({ ...d, mode: '' }));
  }, [onsiteFull, data.mode]);

  const set = (key: keyof Omit<RegistrationInput, 'attendees'>) => (v: string) => setData((d) => ({ ...d, [key]: v }));
  const setAtt = (i: number, key: keyof AttendeeInput) => (v: string) =>
    setData((d) => ({ ...d, attendees: d.attendees.map((a, j) => (j === i ? { ...a, [key]: v } : a)) }));

  const scrollToCard = () => cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  const focusFirstError = (errs: FieldErrors) => {
    const first = Object.keys(errs)[0];
    if (!first) return;
    window.requestAnimationFrame(() => {
      const el = document.getElementById(fieldId(first));
      if (!el) return;
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      (el.matches('[role=radiogroup]') ? (el.querySelector('input') ?? el) : el).focus({ preventScroll: true });
    });
  };

  async function submit() {
    const errs = { ...validateAll(data), ...checkStep1(data) };
    if (Object.keys(errs).length) {
      setErrors(errs);
      setAttempted({ 1: true, 2: true });
      const step1Bad = Object.keys(checkStep1(data)).length > 0;
      if (step1Bad) setStep(1);
      focusFirstError(errs);
      return;
    }
    setStatus('submitting');
    setServerError('');
    const payload: RegistrationInput = {
      ...data,
      mode: data.willAttend === 'Yes' ? data.mode : '',
      attendees:
        data.willAttend === 'Yes'
          ? data.attendees.filter((a, i) => (i === 0 || !attendeeIsBlank(a)) && (data.mode !== 'Onsite' || i < Math.max(1, maxOnsite)))
          : [],
    };
    try {
      const res = await fetch('/api/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        ref?: string;
        emailed?: boolean;
        onlineLink?: string;
        message?: string;
        errors?: FieldErrors;
        onsite?: Availability['onsite'];
      };
      // The last onsite seats were taken while this form was open.
      if (res.status === 409 && json.onsite) setAvail((a) => ({ onlineLinkReady: a?.onlineLinkReady ?? false, onsite: json.onsite! }));
      if (!res.ok || !json.ok || !json.ref) {
        if (json.errors) {
          setErrors(json.errors);
          if (Object.keys(json.errors).some((k) => !k.startsWith('attendees'))) setStep(1);
          focusFirstError(json.errors);
        }
        throw new Error(json.message || 'Hindi naisumite (Submission failed. Please try again.)');
      }
      setResult({ ref: json.ref, data: payload, emailed: Boolean(json.emailed), onlineLink: json.onlineLink ?? '' });
      setStatus('done');
      try {
        sessionStorage.removeItem(DRAFT_KEY);
      } catch {
        /* ignore */
      }
      window.requestAnimationFrame(scrollToCard);
    } catch (e) {
      setStatus('idle');
      setServerError(
        e instanceof TypeError
          ? 'Walang koneksyon sa internet (Network error. Please check your connection and try again.)'
          : (e as Error).message,
      );
    }
  }

  function next(e: React.FormEvent) {
    e.preventDefault();
    if (status === 'submitting') return;
    if (step === 1) {
      const errs = checkStep1(data);
      setAttempted((a) => ({ ...a, 1: true }));
      setErrors(errs);
      if (Object.keys(errs).length) return focusFirstError(errs);
      if (data.willAttend === 'No') return void submit();
      setStep(2);
      setErrors(attempted[2] ? validateStep2(data) : {});
      window.requestAnimationFrame(scrollToCard);
      return;
    }
    setAttempted((a) => ({ ...a, 2: true }));
    void submit();
  }

  function reset() {
    setData(initialData());
    setErrors({});
    setAttempted({ 1: false, 2: false });
    setStep(1);
    setResult(null);
    setStatus('idle');
    void loadAvailability();
    window.requestAnimationFrame(scrollToCard);
  }

  if (status === 'done' && result && result.data.willAttend === 'Yes') {
    return (
      <section className="form-card success-card" ref={cardRef} aria-live="polite">
        <LaunchPass refNo={result.ref} data={result.data} emailed={result.emailed} onlineLink={result.onlineLink} onReset={reset} />
      </section>
    );
  }

  if (status === 'done' && result) {
    return (
      <section className="form-card success-card" ref={cardRef} aria-live="polite">
        <div className="success-drop" aria-hidden="true">
          <svg viewBox="0 0 120 150">
            <defs>
              <linearGradient id="dropFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#5fd3f3" />
                <stop offset="1" stopColor="#0a5aa8" />
              </linearGradient>
            </defs>
            <path className="success-drop-shape" d="M60 6C60 6 12 62 12 96a48 48 0 0 0 96 0C108 62 60 6 60 6Z" fill="url(#dropFill)" />
            <path className="success-drop-check" d="m38 98 15 15 30-32" fill="none" stroke="#fff" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
        <h2 className="success-title">Salamat po! (Thank you!)</h2>
        <p className="success-lead">
          Natanggap na ang tugon ng {withBarangay(result.data.barangay)}. Salamat sa pagpapaalam.
          <span>Your response has been received. Thank you for letting us know.</span>
        </p>

        <div className="ref-box">
          <span className="ref-label">Reference No.</span>
          <strong className="ref-value">{result.ref}</strong>
          <CopyRef value={result.ref} />
        </div>
        <p className="ref-note">Pakitago ang reference number na ito (Please keep this reference number for your records.)</p>
        {result.emailed && (
          <p className="emailed-note" role="status">
            <Mail width={18} height={18} />
            <span>
              Naipadala rin ang kumpirmasyon sa <b>{result.data.focalEmail}</b>.
              <small>A confirmation is on its way by email.</small>
            </span>
          </p>
        )}

        <dl className="summary">
          <div>
            <dt>Barangay</dt>
            <dd>
              {result.data.barangay}, {result.data.city}
            </dd>
          </div>
          <div>
            <dt>Focal Person</dt>
            <dd>{result.data.focalPerson}</dd>
          </div>
          <div>
            <dt>Dadalo (Attending)</dt>
            <dd>Hindi (No)</dd>
          </div>
        </dl>

        <button type="button" className="btn btn-primary" onClick={reset}>
          Magsumite ng panibagong tugon (Submit another response)
        </button>
      </section>
    );
  }

  const submitting = status === 'submitting';
  const finalLabel = step === 2 || data.willAttend === 'No';

  return (
    <section className="form-card" ref={cardRef}>
      <ol className="stepper" aria-label="Form progress">
        {[
          { n: 1, fil: 'Impormasyon ng Barangay', en: 'Barangay Information' },
          { n: 2, fil: 'Mga Dadalo', en: 'Attendees' },
        ].map((s) => (
          <li
            key={s.n}
            className={`step${step === s.n ? ' is-current' : ''}${step > s.n ? ' is-done' : ''}${
              s.n === 2 && data.willAttend === 'No' ? ' is-skipped' : ''
            }`}
            aria-current={step === s.n ? 'step' : undefined}
          >
            <span className="step-drop">
              <span>{step > s.n ? <Check width={16} height={16} /> : s.n}</span>
            </span>
            <span className="step-text">
              <b>{s.fil}</b>
              <small>{s.en}</small>
            </span>
          </li>
        ))}
      </ol>
      <div className="progress" aria-hidden="true">
        <span style={{ width: step === 1 ? '50%' : '100%' }} />
      </div>

      <form onSubmit={next} noValidate>
        {/* Honeypot: hidden from people, tempting to bots. */}
        <div className="hp" aria-hidden="true">
          <label>
            Website
            <input tabIndex={-1} autoComplete="off" value={data.website} onChange={(e) => set('website')(e.target.value)} />
          </label>
        </div>

        {step === 1 ? (
          <div className="section" key="s1">
            <header className="section-head">
              <p className="section-kicker">Unang Bahagi (Section 1)</p>
              <h2>
                Paabiso sa Data Privacy at Impormasyon ng Barangay
                <span>Data Privacy &amp; Barangay Information</span>
              </h2>
            </header>

            <div className="privacy">
              <div className="privacy-head">
                <Shield />
                <div>
                  <b>Paabiso sa Data Privacy</b>
                  <small>Data Privacy Notice</small>
                </div>
              </div>
              <div className="privacy-body" tabIndex={0}>
                <p>
                  Ang Metropolitan Waterworks and Sewerage System – Regulatory Office (MWSS RO) ay nangangalap ng personal na
                  impormasyon sa form na ito para sa pagpaparehistro, pakikipag-ugnayan, at paghahanda para sa Opisyal na
                  Paglulunsad at sa mga gawain ng Water Efficiency Program (WEP). Maaari itong ibahagi sa mga concessionaire (Manila
                  Water Company, Inc. at Maynilad Water Services, Inc.) para lamang sa layuning ito. Ang inyong impormasyon ay
                  iingatan alinsunod sa Republic Act No. 10173 (Data Privacy Act of 2012) at hindi gagamitin sa ibang layunin nang
                  walang inyong pahintulot. Sa pagpili ng “Sumasang-ayon” (Agree), nagbibigay kayo ng pahintulot sa pagkalap at
                  pagproseso ng impormasyong ibinigay, kabilang ang PWD status ng mga dumalo, para sa mga layuning ito. Maaari
                  kayong makipag-ugnayan sa MWSS RO upang ma-access o maitama ang inyong impormasyon.
                </p>
                <p lang="en">
                  The MWSS Regulatory Office collects the personal information in this form for the registration, coordination and
                  preparation of the Official Launch and the activities of the Water Efficiency Program (WEP). It may be shared with the
                  concessionaires (Manila Water Company, Inc. and Maynilad Water Services, Inc.) solely for this purpose. Your
                  information will be protected in accordance with Republic Act No. 10173 (Data Privacy Act of 2012) and will not be
                  used for any other purpose without your consent. By selecting “Agree”, you consent to the collection and
                  processing of the information provided, including attendees’ PWD status, for these purposes. You may contact MWSS
                  RO to access or correct your information.
                </p>
              </div>
              <ChoiceGroup
                name="consent"
                fil="Sumasang-ayon ka ba sa Paabiso sa Data Privacy?"
                en="Do you agree to the Data Privacy Notice?"
                required
                options={CONSENT_OPTIONS}
                value={data.consent}
                onChange={set('consent')}
                error={errors.consent}
              />
              {data.consent === 'Not Agree' && (
                <p className="callout callout-warn" role="status">
                  <Alert />
                  <span>
                    Kailangan ang inyong pahintulot upang maiproseso ang rehistro.
                    <small>Your consent is required to process the registration. Select “Agree” to continue.</small>
                  </span>
                </p>
              )}
            </div>

            <fieldset className="group" disabled={data.consent === 'Not Agree'}>
              <legend className="group-title">
                <Building />
                Impormasyon ng Barangay <small>Barangay Information</small>
              </legend>
              <div className="grid-2">
                <CitySelect
                  name="city"
                  fil="Lungsod / Bayan"
                  en="City / Municipality"
                  required
                  icon={<MapPin />}
                  value={data.city}
                  onChange={set('city')}
                  error={errors.city}
                />
                <TextField
                  name="barangay"
                  fil="Pangalan ng Barangay"
                  en="Name of Barangay"
                  required
                  placeholder="hal. Blue Ridge B"
                  value={data.barangay}
                  onChange={set('barangay')}
                  error={errors.barangay}
                />
              </div>
              <TextField
                name="hallAddress"
                fil="Lokasyon ng Barangay Hall"
                en="Address of Barangay Hall"
                required
                multiline
                maxLength={400}
                autoComplete="street-address"
                placeholder="Numero, Kalye, Barangay, Lungsod (No., Street, Barangay, City)"
                value={data.hallAddress}
                onChange={set('hallAddress')}
                error={errors.hallAddress}
              />
              <div className="grid-2">
                <TextField
                  name="brgyContact"
                  fil="Telepono / Mobile Number ng Barangay"
                  en="Barangay Contact Number"
                  required
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="hal. (02) 8123-4567 o 0917 123 4567"
                  value={data.brgyContact}
                  onChange={set('brgyContact')}
                  error={errors.brgyContact}
                />
                <TextField
                  name="brgyEmail"
                  fil="Email Address ng Barangay"
                  en="Barangay Email Address"
                  optional
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  placeholder="barangay@example.com"
                  value={data.brgyEmail}
                  onChange={set('brgyEmail')}
                  error={errors.brgyEmail}
                />
              </div>
              <TextField
                name="chairperson"
                fil="Pangalan ng Punong Barangay / Kapitan"
                en="Name of Barangay Chairperson"
                required
                autoComplete="off"
                placeholder="Hon. Juan Dela Cruz"
                value={data.chairperson}
                onChange={set('chairperson')}
                error={errors.chairperson}
              />
            </fieldset>

            <fieldset className="group" disabled={data.consent === 'Not Agree'}>
              <legend className="group-title">
                <Users />
                Nakatalagang Kinatawan para sa WEP <small>Focal Person for the Water Efficiency Program</small>
              </legend>
              <TextField
                name="focalPerson"
                fil="Nakatalagang Kinatawan para sa Water Efficiency Program"
                en="Focal Person for Water Efficiency Program"
                required
                autoComplete="name"
                placeholder="Buong Pangalan (Full Name)"
                value={data.focalPerson}
                onChange={set('focalPerson')}
                error={errors.focalPerson}
              />
              <div className="grid-2">
                <TextField
                  name="focalContact"
                  fil="Contact Number ng Nakatalagang Kinatawan"
                  en="Contact Number of the Focal Person"
                  required
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="0917 123 4567"
                  value={data.focalContact}
                  onChange={set('focalContact')}
                  error={errors.focalContact}
                />
                <TextField
                  name="focalEmail"
                  fil="Email Address ng Nakatalagang Kinatawan"
                  en="Email Address of the Focal Person"
                  required
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  placeholder="pangalan@example.com"
                  value={data.focalEmail}
                  onChange={set('focalEmail')}
                  error={errors.focalEmail}
                />
              </div>
            </fieldset>

            <fieldset className="group group-attend" disabled={data.consent === 'Not Agree'}>
              <ChoiceGroup
                name="willAttend"
                fil={`Pagpapatibay ng Pagdalo: Dadalo ba ang (mga) kinatawan ng inyong Barangay sa ${EVENT.titleFil} sa ${EVENT.dateFil} (${EVENT.time})${EVENT.venue ? ` sa ${EVENT.venue}` : ''}?`}
                en={`Attendance Confirmation: Will representative/s from your Barangay attend the ${EVENT.title} on ${EVENT.dateEn} (${EVENT.time})${EVENT.venue ? ` at the ${EVENT.venue}` : ''}?`}
                description={
                  EVENT.venue ? undefined : (
                    <p className="venue-tba">
                      <MapPin width={16} height={16} />
                      {VENUE_TBA.fil} ({VENUE_TBA.en})
                    </p>
                  )
                }
                required
                options={YES_NO}
                value={data.willAttend}
                onChange={set('willAttend')}
                error={errors.willAttend}
              />
              {data.willAttend === 'Yes' && (
                <ChoiceGroup
                  name="mode"
                  fil="Paano dadalo ang (mga) kinatawan ng inyong barangay?"
                  en="How will your barangay's representative/s attend?"
                  description={
                    avail?.onsite && avail.onsite.left !== null ? (
                      <p className={`seats-note${onsiteFull ? ' is-full' : ''}`}>
                        <Users width={16} height={16} />
                        {onsiteFull
                          ? 'Puno na ang onsite — online na lamang ang maaari (Onsite is full — you can still join online)'
                          : `Natitirang upuan onsite: ${avail.onsite.left} (Onsite seats left: ${avail.onsite.left})`}
                      </p>
                    ) : undefined
                  }
                  required
                  options={ATTEND_MODES.map((m) =>
                    m.value === 'Onsite' && onsiteFull
                      ? { value: m.value, fil: 'Onsite — Puno na', en: 'Onsite seats are full', disabled: true }
                      : m,
                  )}
                  value={data.mode}
                  onChange={set('mode')}
                  error={errors.mode}
                />
              )}
              {data.willAttend === 'Yes' && data.mode === 'Online' && (
                <p className="callout callout-info" role="status">
                  <Info />
                  <span>
                    {avail?.onlineLinkReady
                      ? 'Makikita ang link pagkasumite, at ipapadala rin ito sa email ng focal person.'
                      : 'Ipapadala namin ang link sa email ng focal person bago ang paglulunsad.'}
                    <small>
                      {avail?.onlineLinkReady
                        ? 'You will see the link to join right after submitting, and it is emailed to the focal person.'
                        : 'We will email the link to join to the focal person before the launch.'}
                    </small>
                  </span>
                </p>
              )}
              {data.willAttend === 'No' && (
                <p className="callout callout-info" role="status">
                  <Info />
                  <span>
                    Salamat sa pagpapaalam. Maaari nang isumite ang inyong tugon.
                    <small>Thank you for letting us know. You can submit your response now — attendee details are not needed.</small>
                  </span>
                </p>
              )}
            </fieldset>
          </div>
        ) : (
          <div className="section" key="s2">
            <header className="section-head">
              <p className="section-kicker">Ikalawang Bahagi (Section 2)</p>
              <h2>
                Impormasyon ng mga Inaasahang Dadalo
                <span>Delegate / Attendee Information</span>
              </h2>
            </header>
            {!(data.mode === 'Onsite' && maxOnsite < EVENT.maxAttendees) && (
              <p className="callout callout-info">
                <Info />
                <span>
                  Hanggang dalawang (2) kinatawan bawat barangay.
                  <small>Up to two (2) representatives per barangay. The second attendee is optional.</small>
                </span>
              </p>
            )}

            {data.mode === 'Onsite' && maxOnsite < EVENT.maxAttendees && (
              <p className="callout callout-warn" role="status">
                <Users />
                <span>
                  Isang (1) upuan na lamang ang natitira onsite, kaya isang dadalo lamang ang maaaring irehistro onsite.
                  <small>Only one onsite seat is left, so only one attendee can be registered onsite. A second representative can register online in a separate response.</small>
                </span>
              </p>
            )}

            {[0, 1].slice(0, data.mode === 'Onsite' ? Math.max(1, maxOnsite) : EVENT.maxAttendees).map((i) => {
              const a = data.attendees[i];
              const k = (f: string) => `attendees.${i}.${f}`;
              const ordinal = i === 0 ? { fil: 'Unang', en: '1' } : { fil: 'Pangalawang', en: '2' };
              return (
                <fieldset className="group attendee" key={i}>
                  <legend className="group-title">
                    <span className="attendee-badge">{i + 1}</span>
                    {i === 0 ? 'Unang Dadalo' : 'Pangalawang Dadalo'} <small>Attendee {i + 1}</small>
                    {i === 1 && <span className="opt">Opsyonal (Optional)</span>}
                    {i === 1 && !attendeeIsBlank(a) && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm attendee-clear"
                        onClick={() => setData((d) => ({ ...d, attendees: [d.attendees[0], blankAttendee()] }))}
                      >
                        Burahin (Clear)
                      </button>
                    )}
                  </legend>
                  <div className="grid-2">
                    <TextField
                      name={k('name')}
                      fil={`Pangalan ng ${ordinal.fil} Dadalo`}
                      en={`Name of attendee ${ordinal.en}`}
                      required={i === 0}
                      autoComplete="off"
                      placeholder="Buong Pangalan (Full Name)"
                      value={a.name}
                      onChange={setAtt(i, 'name')}
                      error={errors[k('name')]}
                    />
                    <TextField
                      name={k('contact')}
                      fil="Contact Number"
                      en="Mobile or landline number"
                      required={i === 0}
                      type="tel"
                      inputMode="tel"
                      autoComplete="off"
                      placeholder="0917 123 4567"
                      value={a.contact}
                      onChange={setAtt(i, 'contact')}
                      error={errors[k('contact')]}
                    />
                  </div>
                  <ChoiceGroup
                    name={k('gender')}
                    fil="Kasarian"
                    en="Gender"
                    required={i === 0}
                    columns={3}
                    options={GENDERS}
                    value={a.gender}
                    onChange={setAtt(i, 'gender')}
                    error={errors[k('gender')]}
                  />
                  <ChoiceGroup
                    name={k('pwd')}
                    fil="Ang dadalo ba ay kabilang sa sektor ng Persons with Disability (PWD)?"
                    en="Is this attendee a member of the PWD sector?"
                    required={i === 0}
                    options={YES_NO}
                    value={a.pwd}
                    onChange={setAtt(i, 'pwd')}
                    error={errors[k('pwd')]}
                  />
                </fieldset>
              );
            })}
          </div>
        )}

        {serverError && (
          <p className="callout callout-error" role="alert">
            <Alert />
            <span>{serverError}</span>
          </p>
        )}

        <div className="actions">
          {step === 2 ? (
            <button
              type="button"
              className="btn btn-ghost"
              disabled={submitting}
              onClick={() => {
                setStep(1);
                setErrors(attempted[1] ? checkStep1(data) : {});
                window.requestAnimationFrame(scrollToCard);
              }}
            >
              <ArrowLeft />
              Bumalik (Back)
            </button>
          ) : (
            <span className="actions-note">
              <span className="req">*</span> Kinakailangan (Required)
            </span>
          )}
          <button
            type="submit"
            className={`btn btn-primary${submitting ? ' is-loading' : ''}`}
            disabled={submitting || data.consent === 'Not Agree'}
          >
            {submitting ? (
              <>
                <span className="spinner" aria-hidden="true" />
                Isinusumite… (Submitting…)
              </>
            ) : finalLabel ? (
              <>
                Isumite (Submit)
                <Check />
              </>
            ) : (
              <>
                Susunod (Next)
                <ArrowRight />
              </>
            )}
          </button>
        </div>
      </form>
    </section>
  );
}
