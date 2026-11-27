// Shared by the feedback form (instant feedback) and /api/feedback (the authority).
import { ALL_CITIES, GENDERS, withBarangay } from '../config';
import type { Gender } from '../types';
import { clean, isEmail, MSG } from '../validation';
import {
  BASELINE_BILLS,
  EVENT_RATINGS,
  OPEN_QUESTIONS,
  PARTICIPANT_TYPES,
  PLANNED_INITIATIVES,
  RATINGS,
  SUPPORT_NEEDED,
  WEP_RATINGS,
  WILL_JOIN,
  type OpenKey,
  type ParticipantType,
  type RatingKey,
} from './questions';

/** What the browser sends to /api/feedback. */
export interface FeedbackInput {
  consent: 'Agree' | 'Not Agree' | '';
  /** Printed on the certificate. */
  name: string;
  /** Where the certificate is sent. */
  email: string;
  type: ParticipantType | '';
  city: string;
  barangay: string;
  organization: string;
  gender: Gender | '';
  ratings: Partial<Record<RatingKey, number>>;
  willJoin: string;
  bills: string;
  plans: string[];
  support: string[];
  useful: string;
  improve: string;
  questions: string;
  /** Honeypot — real people never fill this in. */
  website?: string;
}

export type FeedbackErrors = Record<string, string>;

export const FEEDBACK_MSG = {
  name: 'Mga titik lamang, at . , \' - ( ) (Please use letters only, plus . , \' - ( ))',
  nameShort: 'Pakisulat ang buong pangalan (Please write your full name)',
  rate: 'Pumili ng marka mula 1 hanggang 5 (Please choose a rating from 1 to 5)',
};

export const NAME_MAX = 60;
export const OPEN_MAX = 600;
const NAME_RE = /^[\p{L}\p{M}][\p{L}\p{M} .,'’\-()]*$/u;

/** "juan  dela cruz", "J.Dela Cruz" → tidy spacing ("J. Dela Cruz"); the certificate prints it in capitals. */
export function tidyName(v: string) {
  return v
    .replace(/\s+/g, ' ')
    .replace(/\.(?=\p{L})/gu, '. ')
    .trim();
}

export const isBarangay = (d: Pick<FeedbackInput, 'type'>) => d.type === 'Barangay';

/** What the certificate says the participant is "of": their barangay, or their office. */
export function affiliationOf(d: Pick<FeedbackInput, 'type' | 'barangay' | 'city' | 'organization'>) {
  if (isBarangay(d)) return d.barangay && d.city ? `${withBarangay(d.barangay)}, ${d.city}` : '';
  return d.organization;
}

const label = <T extends { value: string; en: string }>(list: readonly T[], v: string) => list.find((o) => o.value === v);

export function validateParticipant(d: FeedbackInput): FeedbackErrors {
  const e: FeedbackErrors = {};
  if (d.consent !== 'Agree') e.consent = d.consent === 'Not Agree' ? MSG.consent : MSG.choose;
  const letters = d.name.replace(/[^\p{L}]/gu, '').length;
  if (!d.name) e.name = MSG.required;
  else if (d.name.length > NAME_MAX) e.name = MSG.tooLong;
  else if (!NAME_RE.test(d.name)) e.name = FEEDBACK_MSG.name;
  else if (letters < 3) e.name = FEEDBACK_MSG.nameShort;
  if (!d.email) e.email = MSG.required;
  else if (!isEmail(d.email)) e.email = MSG.email;
  if (!label(PARTICIPANT_TYPES, d.type)) e.type = MSG.choose;
  else if (isBarangay(d)) {
    if (!ALL_CITIES.includes(d.city)) e.city = MSG.choose;
    if (!d.barangay) e.barangay = MSG.required;
    else if (d.barangay.length > 80) e.barangay = MSG.tooLong;
  } else if (!d.organization) e.organization = MSG.required;
  else if (d.organization.length > 120) e.organization = MSG.tooLong;
  if (!GENDERS.some((g) => g.value === d.gender)) e.gender = MSG.choose;
  return e;
}

const rated = (e: FeedbackErrors, d: FeedbackInput, items: readonly { key: RatingKey }[]) => {
  for (const { key } of items) {
    const v = d.ratings[key];
    if (!(typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 5)) e[`ratings.${key}`] = FEEDBACK_MSG.rate;
  }
};

export function validateEvaluation(d: FeedbackInput): FeedbackErrors {
  const e: FeedbackErrors = {};
  rated(e, d, EVENT_RATINGS);
  return e;
}

export function validateProgram(d: FeedbackInput): FeedbackErrors {
  const e: FeedbackErrors = {};
  rated(e, d, WEP_RATINGS);
  if (isBarangay(d)) {
    if (!label(WILL_JOIN, d.willJoin)) e.willJoin = MSG.choose;
    if (!label(BASELINE_BILLS, d.bills)) e.bills = MSG.choose;
  }
  for (const { key } of OPEN_QUESTIONS) if (d[key].length > OPEN_MAX) e[key] = MSG.tooLong;
  return e;
}

export const FEEDBACK_STEPS = [validateParticipant, validateEvaluation, validateProgram] as const;

export function validateFeedback(d: FeedbackInput): FeedbackErrors {
  return { ...validateParticipant(d), ...validateEvaluation(d), ...validateProgram(d) };
}

/** Which step (0–2) an error key belongs to. */
export function stepOfError(key: string) {
  if (key.startsWith('ratings.')) return EVENT_RATINGS.some((r) => `ratings.${r.key}` === key) ? 1 : 2;
  return ['willJoin', 'bills', 'plans', 'support', ...OPEN_QUESTIONS.map((q) => q.key)].includes(key) ? 2 : 0;
}

/** Coerce an untrusted request body into a FeedbackInput with trimmed strings and known choices only. */
export function normalizeFeedback(body: unknown): FeedbackInput {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const r = (b.ratings && typeof b.ratings === 'object' ? b.ratings : {}) as Record<string, unknown>;
  const ratings: Partial<Record<RatingKey, number>> = {};
  for (const { key } of RATINGS) {
    const v = Number(r[key]);
    if (Number.isInteger(v) && v >= 1 && v <= 5) ratings[key] = v;
  }
  const many = (v: unknown, list: readonly { value: string }[]) =>
    Array.isArray(v) ? list.map((o) => o.value).filter((x) => v.includes(x)) : [];
  const open = (k: OpenKey) => (typeof b[k] === 'string' ? (b[k] as string).replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, OPEN_MAX + 1) : '');
  const type = clean(b.type) as FeedbackInput['type'];
  return {
    consent: clean(b.consent) as FeedbackInput['consent'],
    name: tidyName(clean(b.name, NAME_MAX)),
    email: clean(b.email).toLowerCase(),
    type,
    city: type === 'Barangay' ? clean(b.city) : '',
    barangay: type === 'Barangay' ? clean(b.barangay, 80) : '',
    organization: type === 'Barangay' ? '' : clean(b.organization, 120),
    gender: clean(b.gender) as FeedbackInput['gender'],
    ratings,
    willJoin: type === 'Barangay' ? clean(b.willJoin) : '',
    bills: type === 'Barangay' ? clean(b.bills) : '',
    plans: type === 'Barangay' ? many(b.plans, PLANNED_INITIATIVES) : [],
    support: type === 'Barangay' ? many(b.support, SUPPORT_NEEDED) : [],
    useful: open('useful'),
    improve: open('improve'),
    questions: open('questions'),
    website: clean(b.website),
  };
}
