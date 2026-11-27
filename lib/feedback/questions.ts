// The post-event feedback form: its questions, answer choices and when it opens. Shared by the form
// (components/feedback) and the server (/api/feedback). Filipino first, English underneath, like the
// registration form.
import { EVENT } from '../config';

export const FEEDBACK = {
  /**
   * When the form opens on the live site (Philippine time): the start of the launch. Before that the page
   * says when it opens. Organizers signed in to the dashboard, and preview/local copies, can use it any time.
   */
  opensAt: EVENT.startsAt,
  /** The Airtable table for the answers (created automatically on the first response). */
  tableName: 'WEP Official Launch Feedback',
} as const;

export interface Option<V extends string = string> {
  value: V;
  fil: string;
  en: string;
}

// ---------------------------------------------------------------- section 1: the participant

export const PARTICIPANT_TYPES = [
  { value: 'Barangay', fil: 'Opisyal o kinatawan ng Barangay', en: 'Barangay official or representative' },
  { value: 'City/Municipal LGU', fil: 'Pamahalaang Lungsod o Bayan', en: 'City or municipal government (LGU)' },
  { value: 'Concessionaire', fil: 'Manila Water o Maynilad', en: 'Manila Water or Maynilad' },
  { value: 'Government Agency', fil: 'MWSS o iba pang ahensya ng pamahalaan', en: 'MWSS or another government agency' },
  { value: 'Other', fil: 'Iba pa', en: 'Other organization' },
] as const satisfies readonly Option[];
export type ParticipantType = (typeof PARTICIPANT_TYPES)[number]['value'];

// ---------------------------------------------------------------- section 2: rating the launch

export interface Scale {
  value: number;
  fil: string;
  en: string;
}

export const RATING_SCALE: readonly Scale[] = [
  { value: 1, fil: 'Napakahina', en: 'Poor' },
  { value: 2, fil: 'Mahina', en: 'Fair' },
  { value: 3, fil: 'Katamtaman', en: 'Satisfactory' },
  { value: 4, fil: 'Mahusay', en: 'Very good' },
  { value: 5, fil: 'Napakahusay', en: 'Excellent' },
];

export const CLARITY_SCALE: readonly Scale[] = [
  { value: 1, fil: 'Hindi malinaw', en: 'Not clear' },
  { value: 2, fil: 'Bahagyang malinaw', en: 'Slightly clear' },
  { value: 3, fil: 'Katamtaman', en: 'Fairly clear' },
  { value: 4, fil: 'Malinaw', en: 'Clear' },
  { value: 5, fil: 'Lubos na malinaw', en: 'Very clear' },
];

export interface RatingItem {
  key: string;
  fil: string;
  en: string;
  /** The Airtable column. */
  column: string;
}

export const EVENT_RATINGS = [
  { key: 'flow', fil: 'Daloy at kaayusan ng programa', en: 'Program flow and organization', column: 'Program Flow' },
  { key: 'presentations', fil: 'Linaw at kaugnayan ng mga presentasyon', en: 'Clarity and relevance of the presentations', column: 'Presentations' },
  { key: 'speakers', fil: 'Kahusayan ng mga tagapagsalita', en: 'Knowledge and delivery of the speakers', column: 'Speakers' },
  { key: 'forum', fil: 'Pagkakataong magtanong (open forum)', en: 'Chance to ask questions (open forum)', column: 'Open Forum' },
  { key: 'registration', fil: 'Pagpaparehistro at check-in', en: 'Registration and check-in', column: 'Registration & Check-in' },
  { key: 'venue', fil: 'Lugar, kagamitan at accessibility', en: 'Venue, facilities and accessibility', column: 'Venue & Facilities' },
  { key: 'time', fil: 'Pamamahala ng oras', en: 'Time management', column: 'Time Management' },
  { key: 'overall', fil: 'Kabuuang kasiyahan sa paglulunsad', en: 'Overall satisfaction with the launch', column: 'Overall Satisfaction' },
] as const satisfies readonly RatingItem[];

// ---------------------------------------------------------------- section 3: the program itself

export const WEP_RATINGS = [
  { key: 'objectives', fil: 'Mga layunin ng Water Efficiency Program', en: 'The objectives of the Water Efficiency Program', column: 'Clarity: WEP Objectives' },
  {
    key: 'joining',
    fil: 'Paano sumali at ang mga kailangan (12 buwang water bills, Enero–Disyembre 2026)',
    en: 'How to join and what is needed (12 months of water bills, January–December 2026)',
    column: 'Clarity: How to Join',
  },
  {
    key: 'reporting',
    fil: 'Pagsubaybay at semi-annual na ulat (Hulyo at Pebrero)',
    en: 'Monitoring and the semi-annual progress reports (July and February)',
    column: 'Clarity: Monitoring & Reporting',
  },
  { key: 'criteria', fil: 'Pamantayan sa pagsusuri at mga parangal', en: 'The evaluation criteria and the awards', column: 'Clarity: Criteria & Awards' },
] as const satisfies readonly RatingItem[];

export const RATINGS = [...EVENT_RATINGS, ...WEP_RATINGS];
export type RatingKey = (typeof RATINGS)[number]['key'];

/** For barangays only. */
export const WILL_JOIN = [
  { value: 'Yes', fil: 'Oo, sasali kami', en: 'Yes, we will join' },
  { value: 'Already registered', fil: 'Nakarehistro na kami', en: 'We have already registered' },
  { value: 'Undecided', fil: 'Pag-uusapan pa', en: 'Still to be decided' },
  { value: 'Not yet', fil: 'Hindi pa sa ngayon', en: 'Not at this time' },
] as const satisfies readonly Option[];

export const BASELINE_BILLS = [
  { value: 'Complete', fil: 'Oo, kumpleto', en: 'Yes, all 12 months' },
  { value: 'Some months', fil: 'Ilang buwan lamang', en: 'Only some months' },
  { value: 'None yet', fil: 'Wala pa', en: 'Not yet' },
  { value: 'Not sure', fil: 'Hindi tiyak', en: 'Not sure' },
] as const satisfies readonly Option[];

export const PLANNED_INITIATIVES = [
  { value: 'IEC campaigns', fil: 'IEC campaign sa pagtitipid ng tubig', en: 'IEC campaigns on saving water' },
  { value: 'Leak audits and repairs', fil: 'Leak audit at mabilisang pagkukumpuni', en: 'Leak audits and quick repairs' },
  { value: 'Low-flow fixtures', fil: 'Low-flow fixtures sa mga pasilidad', en: 'Low-flow fixtures in barangay facilities' },
  { value: 'Rainwater harvesting / reuse', fil: 'Rainwater harvesting o muling paggamit ng tubig', en: 'Rainwater harvesting or water reuse' },
  { value: 'Resolution or ordinance', fil: 'Resolusyon o ordinansa sa pagtitipid', en: 'A resolution or ordinance on saving water' },
  { value: 'Women, youth, seniors and PWDs', fil: 'Pakikilahok ng kababaihan, kabataan, senior at PWD', en: 'Involving women, youth, seniors and PWDs' },
] as const satisfies readonly Option[];

export const SUPPORT_NEEDED = [
  { value: 'Baseline water bills', fil: 'Gabay sa pag-iipon ng baseline water bills', en: 'Guidance on gathering the baseline water bills' },
  { value: 'Leak detection training', fil: 'Pagsasanay sa leak detection at water audit', en: 'Training on leak detection and water audits' },
  { value: 'IEC materials', fil: 'IEC materials (poster, tarpaulin, social media)', en: 'IEC materials (posters, tarpaulins, social media)' },
  { value: 'Concessionaire technical help', fil: 'Teknikal na tulong mula sa Manila Water / Maynilad', en: 'Technical help from Manila Water / Maynilad' },
  { value: 'Drafting a resolution', fil: 'Tulong sa paggawa ng resolusyon o ordinansa', en: 'Help drafting a resolution or ordinance' },
  { value: 'Reporting and uploads', fil: 'Gabay sa pag-uulat at pag-upload ng dokumento', en: 'Guidance on reporting and uploading documents' },
] as const satisfies readonly Option[];

export const OPEN_QUESTIONS = [
  { key: 'useful', fil: 'Ano ang pinakanakatulong sa inyo sa paglulunsad?', en: 'What did you find most useful?', column: 'Most Useful' },
  { key: 'improve', fil: 'Ano ang maimumungkahi ninyo para sa susunod?', en: 'What could we do better next time?', column: 'Suggestions' },
  { key: 'questions', fil: 'May tanong pa ba kayo tungkol sa WEP?', en: 'Any questions about the WEP you would like answered?', column: 'Questions about WEP' },
] as const;
export type OpenKey = (typeof OPEN_QUESTIONS)[number]['key'];

/** Is the form open to everyone yet? */
export function feedbackOpenNow(now = Date.now()) {
  return now >= new Date(FEEDBACK.opensAt).getTime();
}
