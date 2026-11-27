'use client';

import { useEffect, useRef, useState } from 'react';
import { GENDERS } from '@/lib/config';
import {
  BASELINE_BILLS,
  CLARITY_SCALE,
  EVENT_RATINGS,
  OPEN_QUESTIONS,
  PARTICIPANT_TYPES,
  PLANNED_INITIATIVES,
  RATING_SCALE,
  SUPPORT_NEEDED,
  WEP_RATINGS,
  WILL_JOIN,
  type RatingKey,
} from '@/lib/feedback/questions';
import {
  affiliationOf,
  FEEDBACK_STEPS,
  isBarangay,
  NAME_MAX,
  OPEN_MAX,
  stepOfError,
  tidyName,
  validateFeedback,
  type FeedbackErrors,
  type FeedbackInput,
} from '@/lib/feedback/validation';
import { Alert, ArrowLeft, ArrowRight, Building, Check, ClipboardList, Download, Mail, MapPin, Shield, Sparkle, Users } from '../Icons';
import { CheckGroup, ChoiceGroup, CitySelect, fieldId, RatingLegend, RatingRow, TextField } from '../form/Fields';
import { CopyRef } from '../form/LaunchPass';

const DRAFT_KEY = 'wep-ol-feedback-v1';
const initialData = (): FeedbackInput => ({
  consent: '',
  name: '',
  email: '',
  type: '',
  city: '',
  barangay: '',
  organization: '',
  gender: '',
  ratings: {},
  willJoin: '',
  bills: '',
  plans: [],
  support: [],
  useful: '',
  improve: '',
  questions: '',
  website: '',
});

const CONSENT_OPTIONS = [
  { value: 'Agree', fil: 'Sumasang-ayon', en: 'Agree' },
  { value: 'Not Agree', fil: 'Hindi sumasang-ayon', en: 'Not Agree' },
] as const;

const STEPS = [
  { fil: 'Kalahok', en: 'About you' },
  { fil: 'Pagsusuri', en: 'Rate the launch' },
  { fil: 'Ang WEP', en: 'The program' },
] as const;

const ORG_PLACEHOLDER: Record<string, string> = {
  'City/Municipal LGU': 'hal. Pamahalaang Lungsod ng Quezon',
  Concessionaire: 'hal. Manila Water Company, Inc.',
  'Government Agency': 'hal. MWSS Regulatory Office',
  Other: 'Pangalan ng organisasyon (Name of organization)',
};

interface Issued {
  no: string;
  name: string;
  affiliation: string;
  token: string;
  emailed: boolean;
  email: string;
}

type Status = 'idle' | 'submitting' | 'done';

export default function FeedbackForm() {
  const [data, setData] = useState<FeedbackInput>(initialData);
  const [step, setStep] = useState(0);
  const [errors, setErrors] = useState<FeedbackErrors>({});
  const [attempted, setAttempted] = useState([false, false, false]);
  const [status, setStatus] = useState<Status>('idle');
  const [serverError, setServerError] = useState('');
  const [issued, setIssued] = useState<Issued | null>(null);
  const cardRef = useRef<HTMLElement>(null);
  const loaded = useRef(false);

  // An unfinished form survives a refresh in this tab only (shared phones and laptops at the venue).
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(DRAFT_KEY);
      if (raw) setData((d) => ({ ...d, ...(JSON.parse(raw) as Partial<FeedbackInput>), website: '' }));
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

  // Once a step has been attempted, re-check it as the participant answers.
  useEffect(() => {
    if (attempted[step]) setErrors(FEEDBACK_STEPS[step](data));
  }, [data, step, attempted]);

  const set = <K extends keyof FeedbackInput>(key: K) => (v: FeedbackInput[K]) => setData((d) => ({ ...d, [key]: v }));
  const rate = (key: RatingKey) => (v: number) => setData((d) => ({ ...d, ratings: { ...d.ratings, [key]: v } }));

  const scrollToCard = () => cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const focusFirstError = (errs: FeedbackErrors) => {
    const first = Object.keys(errs)[0];
    if (!first) return;
    window.requestAnimationFrame(() => {
      const el = document.getElementById(fieldId(first));
      if (!el) return;
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      (el.matches('[role=radiogroup],[role=group]') ? (el.querySelector('input') ?? el) : el).focus({ preventScroll: true });
    });
  };

  const goTo = (n: number) => {
    setStep(n);
    setErrors(attempted[n] ? FEEDBACK_STEPS[n](data) : {});
    window.requestAnimationFrame(scrollToCard);
  };

  async function submit() {
    const payload = { ...data, name: tidyName(data.name) };
    const errs = validateFeedback(payload);
    if (Object.keys(errs).length) {
      setAttempted([true, true, true]);
      setErrors(errs);
      const first = Math.min(...Object.keys(errs).map(stepOfError));
      if (first !== step) setStep(first);
      setErrors(Object.fromEntries(Object.entries(errs).filter(([k]) => stepOfError(k) === first)));
      focusFirstError(errs);
      return;
    }
    setStatus('submitting');
    setServerError('');
    try {
      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = (await res.json().catch(() => ({}))) as Partial<Issued> & { ok?: boolean; message?: string; errors?: FeedbackErrors };
      if (!res.ok || !json.ok || !json.token || !json.no) {
        if (json.errors) {
          const first = Math.min(...Object.keys(json.errors).map(stepOfError));
          setStep(first);
          setErrors(json.errors);
          focusFirstError(json.errors);
        }
        throw new Error(json.message || 'Hindi naisumite (Submission failed. Please try again.)');
      }
      setIssued({
        no: json.no,
        name: json.name ?? payload.name,
        affiliation: json.affiliation ?? affiliationOf(payload),
        token: json.token,
        emailed: Boolean(json.emailed),
        email: payload.email,
      });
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
        e instanceof TypeError ? 'Walang koneksyon sa internet (Network error. Please check your connection and try again.)' : (e as Error).message,
      );
    }
  }

  function next(e: React.FormEvent) {
    e.preventDefault();
    if (status === 'submitting') return;
    const errs = FEEDBACK_STEPS[step](data);
    setAttempted((a) => a.map((v, i) => (i === step ? true : v)));
    setErrors(errs);
    if (Object.keys(errs).length) return focusFirstError(errs);
    if (step < 2) return goTo(step + 1);
    void submit();
  }

  function reset() {
    setData(initialData());
    setErrors({});
    setAttempted([false, false, false]);
    setStep(0);
    setIssued(null);
    setStatus('idle');
    window.requestAnimationFrame(scrollToCard);
  }

  if (status === 'done' && issued) return <Certificate issued={issued} cardRef={cardRef} onReset={reset} />;

  const submitting = status === 'submitting';
  const barangay = isBarangay(data);
  const certName = tidyName(data.name).toLocaleUpperCase('fil-PH');

  return (
    <section className="form-card" ref={cardRef}>
      <ol className="stepper is-three" aria-label="Form progress">
        {STEPS.map((s, i) => (
          <li key={s.en} className={`step${step === i ? ' is-current' : ''}${step > i ? ' is-done' : ''}`} aria-current={step === i ? 'step' : undefined}>
            <span className="step-drop">
              <span>{step > i ? <Check width={16} height={16} /> : i + 1}</span>
            </span>
            <span className="step-text">
              <b>{s.fil}</b>
              <small>{s.en}</small>
            </span>
          </li>
        ))}
      </ol>
      <div className="progress" aria-hidden="true">
        <span style={{ width: `${((step + 1) / 3) * 100}%` }} />
      </div>

      <form onSubmit={next} noValidate>
        {/* Honeypot: hidden from people, tempting to bots. */}
        <div className="hp" aria-hidden="true">
          <label>
            Website
            <input tabIndex={-1} autoComplete="off" value={data.website} onChange={(e) => set('website')(e.target.value)} />
          </label>
        </div>

        {step === 0 && (
          <div className="section" key="s1">
            <header className="section-head">
              <p className="section-kicker">Unang Bahagi (Section 1)</p>
              <h2>
                Impormasyon ng Kalahok
                <span>About You</span>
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
                  Kinakalap ng MWSS Regulatory Office ang inyong pangalan, email at mga sagot upang suriin ang Opisyal na Paglulunsad
                  ng Water Efficiency Program (WEP), mapabuti ang mga susunod na gawain, at gawin at ipadala ang inyong Sertipiko ng
                  Paglahok. Iingatan ang mga ito alinsunod sa Republic Act No. 10173 (Data Privacy Act of 2012) at hindi gagamitin sa
                  ibang layunin nang walang inyong pahintulot.
                </p>
                <p lang="en">
                  The MWSS Regulatory Office collects your name, email and answers to evaluate the Official Launch of the Water
                  Efficiency Program (WEP), improve future activities, and prepare and send your Certificate of Participation. They will
                  be protected under Republic Act No. 10173 (Data Privacy Act of 2012) and not used for any other purpose without your
                  consent.
                </p>
              </div>
              <ChoiceGroup
                name="consent"
                fil="Sumasang-ayon ka ba sa Paabiso sa Data Privacy?"
                en="Do you agree to the Data Privacy Notice?"
                required
                options={CONSENT_OPTIONS}
                value={data.consent}
                onChange={(v) => set('consent')(v as FeedbackInput['consent'])}
                error={errors.consent}
              />
              {data.consent === 'Not Agree' && (
                <p className="callout callout-warn" role="status">
                  <Alert />
                  <span>
                    Kailangan ang inyong pahintulot upang maisumite ang feedback at makuha ang sertipiko.
                    <small>Your consent is needed to send your feedback and get your certificate. Select “Agree” to continue.</small>
                  </span>
                </p>
              )}
            </div>

            <fieldset className="group" disabled={data.consent === 'Not Agree'}>
              <legend className="group-title">
                <Sparkle />
                Para sa Sertipiko <small>For your certificate</small>
              </legend>
              <TextField
                name="name"
                fil="Buong Pangalan"
                en="Full name, as it should appear on your certificate"
                required
                autoComplete="name"
                maxLength={NAME_MAX}
                placeholder="hal. Juan A. Dela Cruz"
                value={data.name}
                onChange={set('name')}
                error={errors.name}
              />
              <p className={`cert-name${certName ? '' : ' is-empty'}`} aria-live="polite">
                <small>Ganito lalabas sa sertipiko · On your certificate</small>
                <b>{certName || 'JUAN A. DELA CRUZ'}</b>
              </p>
              <TextField
                name="email"
                fil="Email Address"
                en="We will send your certificate here"
                required
                type="email"
                inputMode="email"
                autoComplete="email"
                placeholder="pangalan@example.com"
                value={data.email}
                onChange={set('email')}
                error={errors.email}
              />
            </fieldset>

            <fieldset className="group" disabled={data.consent === 'Not Agree'}>
              <legend className="group-title">
                <Building />
                Pinagmulan <small>Where you are from</small>
              </legend>
              <ChoiceGroup
                name="type"
                fil="Kayo ay mula sa"
                en="You are from"
                required
                columns={1}
                options={PARTICIPANT_TYPES}
                value={data.type}
                onChange={(v) => set('type')(v as FeedbackInput['type'])}
                error={errors.type}
              />
              {data.type &&
                (barangay ? (
                  <div className="grid-2">
                    <CitySelect name="city" fil="Lungsod / Bayan" en="City / Municipality" required icon={<MapPin />} value={data.city} onChange={set('city')} error={errors.city} />
                    <TextField
                      name="barangay"
                      fil="Pangalan ng Barangay"
                      en="Name of Barangay"
                      required
                      maxLength={80}
                      placeholder="hal. Blue Ridge B"
                      value={data.barangay}
                      onChange={set('barangay')}
                      error={errors.barangay}
                    />
                  </div>
                ) : (
                  <TextField
                    name="organization"
                    fil="Opisina o Organisasyon"
                    en="Office or organization (printed on your certificate)"
                    required
                    maxLength={120}
                    placeholder={ORG_PLACEHOLDER[data.type]}
                    value={data.organization}
                    onChange={set('organization')}
                    error={errors.organization}
                  />
                ))}
              <ChoiceGroup
                name="gender"
                fil="Kasarian"
                en="Gender"
                required
                columns={3}
                options={GENDERS}
                value={data.gender}
                onChange={(v) => set('gender')(v as FeedbackInput['gender'])}
                error={errors.gender}
              />
            </fieldset>
          </div>
        )}

        {step === 1 && (
          <div className="section" key="s2">
            <header className="section-head">
              <p className="section-kicker">Ikalawang Bahagi (Section 2)</p>
              <h2>
                Pagsusuri sa Paglulunsad
                <span>Rate the Launch</span>
              </h2>
            </header>
            <fieldset className="group">
              <legend className="group-title">
                <ClipboardList />
                Gaano kahusay ang… <small>How would you rate…</small>
              </legend>
              <RatingLegend scale={RATING_SCALE} />
              <div className="rating-list">
                {EVENT_RATINGS.map((r) => (
                  <RatingRow
                    key={r.key}
                    name={`ratings.${r.key}`}
                    fil={r.fil}
                    en={r.en}
                    scale={RATING_SCALE}
                    value={data.ratings[r.key]}
                    onChange={rate(r.key)}
                    error={errors[`ratings.${r.key}`]}
                  />
                ))}
              </div>
            </fieldset>
          </div>
        )}

        {step === 2 && (
          <div className="section" key="s3">
            <header className="section-head">
              <p className="section-kicker">Ikatlong Bahagi (Section 3)</p>
              <h2>
                Ang Water Efficiency Program
                <span>The Program &amp; Your Comments</span>
              </h2>
            </header>
            <fieldset className="group">
              <legend className="group-title">
                <Sparkle />
                Gaano kalinaw ang… <small>How clear was…</small>
              </legend>
              <RatingLegend scale={CLARITY_SCALE} />
              <div className="rating-list">
                {WEP_RATINGS.map((r) => (
                  <RatingRow
                    key={r.key}
                    name={`ratings.${r.key}`}
                    fil={r.fil}
                    en={r.en}
                    scale={CLARITY_SCALE}
                    value={data.ratings[r.key]}
                    onChange={rate(r.key)}
                    error={errors[`ratings.${r.key}`]}
                  />
                ))}
              </div>
            </fieldset>

            {barangay && (
              <fieldset className="group">
                <legend className="group-title">
                  <Users />
                  Para sa Barangay <small>For barangays</small>
                </legend>
                <ChoiceGroup
                  name="willJoin"
                  fil="Sasali ba ang inyong barangay sa Water Efficiency Program?"
                  en="Will your barangay join the Water Efficiency Program?"
                  required
                  options={WILL_JOIN}
                  value={data.willJoin}
                  onChange={set('willJoin')}
                  error={errors.willJoin}
                />
                <ChoiceGroup
                  name="bills"
                  fil="Kumpleto ba ang water bills ng mga pasilidad ng barangay para sa Enero–Disyembre 2026?"
                  en="Does your barangay have the water bills of its facilities for January–December 2026 (the baseline)?"
                  required
                  options={BASELINE_BILLS}
                  value={data.bills}
                  onChange={set('bills')}
                  error={errors.bills}
                />
                <CheckGroup
                  name="plans"
                  fil="Anong mga hakbang ang balak ninyong gawin?"
                  en="Which water-saving initiatives do you plan? Select all that apply."
                  optional
                  options={PLANNED_INITIATIVES}
                  value={data.plans}
                  onChange={set('plans')}
                  error={errors.plans}
                />
                <CheckGroup
                  name="support"
                  fil="Anong tulong ang kailangan ng inyong barangay?"
                  en="What support does your barangay need? Select all that apply."
                  optional
                  options={SUPPORT_NEEDED}
                  value={data.support}
                  onChange={set('support')}
                  error={errors.support}
                />
              </fieldset>
            )}

            <fieldset className="group">
              <legend className="group-title">
                <Mail />
                Mga Komento <small>Your comments</small>
              </legend>
              {OPEN_QUESTIONS.map((q) => (
                <TextField
                  key={q.key}
                  name={q.key}
                  fil={q.fil}
                  en={q.en}
                  optional
                  multiline
                  maxLength={OPEN_MAX}
                  value={data[q.key]}
                  onChange={set(q.key)}
                  error={errors[q.key]}
                />
              ))}
            </fieldset>

            <p className="callout callout-info">
              <Sparkle />
              <span>
                Pagkasumite, makukuha agad ang inyong Sertipiko ng Paglahok, at ipapadala rin ito sa <b>{data.email || 'inyong email'}</b>.
                <small>Once you submit, your Certificate of Participation is ready to download, and a copy is emailed to you.</small>
              </span>
            </p>
          </div>
        )}

        {serverError && (
          <p className="callout callout-error" role="alert">
            <Alert />
            <span>{serverError}</span>
          </p>
        )}

        <div className="actions">
          {step > 0 ? (
            <button type="button" className="btn btn-ghost" disabled={submitting} onClick={() => goTo(step - 1)}>
              <ArrowLeft />
              Bumalik (Back)
            </button>
          ) : (
            <span className="actions-note">
              <span className="req">*</span> Kinakailangan (Required)
            </span>
          )}
          <button type="submit" className={`btn btn-primary${submitting ? ' is-loading' : ''}`} disabled={submitting || data.consent === 'Not Agree'}>
            {submitting ? (
              <>
                <span className="spinner" aria-hidden="true" />
                Isinusumite… (Submitting…)
              </>
            ) : step === 2 ? (
              <>
                Isumite at kunin ang sertipiko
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

// ---------------------------------------------------------------- the certificate, issued

function Certificate({ issued, cardRef, onReset }: { issued: Issued; cardRef: React.RefObject<HTMLElement | null>; onReset: () => void }) {
  const [loaded, setLoaded] = useState(false);
  const link = `/api/certificate/${issued.token}`;
  return (
    <section className="form-card success-card cert-card" ref={cardRef} aria-live="polite">
      <h2 className="success-title">Salamat po! (Thank you!)</h2>
      <p className="success-lead">
        Narito ang inyong Sertipiko ng Paglahok.
        <span>Here is your Certificate of Participation.</span>
      </p>

      <figure className={`cert-preview${loaded ? ' is-loaded' : ''}`}>
        {!loaded && (
          <figcaption className="cert-loading">
            <span className="spinner" aria-hidden="true" />
            Inihahanda ang sertipiko… (Preparing your certificate…)
          </figcaption>
        )}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`${link}?view=svg`} alt={`Certificate of Participation for ${issued.name}`} width={1584} height={1224} onLoad={() => setLoaded(true)} />
      </figure>

      <div className="cert-actions">
        <a className="btn btn-gold" href={link} download>
          <Download />
          I-download ang PDF
        </a>
        <a className="btn btn-ghost" href={`${link}?view=png`} download>
          <Download />
          I-save bilang larawan (PNG)
        </a>
      </div>

      {issued.emailed && (
        <p className="emailed-note" role="status">
          <Mail width={18} height={18} />
          <span>
            Ipinapadala rin ang kopya sa <b>{issued.email}</b>.
            <small>A copy is on its way to your email, with the PDF attached.</small>
          </span>
        </p>
      )}

      <div className="ref-box">
        <span className="ref-label">Certificate No.</span>
        <strong className="ref-value">{issued.no}</strong>
        <CopyRef value={issued.no} />
      </div>
      <p className="ref-note">
        May mali sa pangalan? Sagutan muli ang form gamit ang tamang pangalan.
        <span>Name misspelled? Just answer the form again with the correct name.</span>
      </p>

      <button type="button" className="btn btn-primary" onClick={onReset}>
        <Users />
        Para sa ibang kalahok (For another participant)
      </button>
    </section>
  );
}
