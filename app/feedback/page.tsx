import type { Metadata } from 'next';
import { Cinzel } from 'next/font/google';
import FeedbackForm from '@/components/feedback/FeedbackForm';
import { Calendar, ClipboardList, Clock, Download, Mail, MapPin, Sparkle } from '@/components/Icons';
import WaterBackground from '@/components/WaterBackground';
import { LOCKUP } from '@/lib/brand-layers';
import { EVENT, venueEn } from '@/lib/config';
import { feedbackAvailable } from '@/lib/feedback/gate';
import { FEEDBACK } from '@/lib/feedback/questions';

// The certificate prints names in Cinzel; the form previews the name in it too.
const cinzel = Cinzel({ subsets: ['latin', 'latin-ext'], weight: ['600'], variable: '--font-cert', display: 'swap' });

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Feedback & Certificate · WEP Official Launch',
  description: `Feedback form for the ${EVENT.title} of the MWSS Regulatory Office. Answer it to get your Certificate of Participation.`,
  openGraph: {
    title: 'Feedback & Certificate — WEP Official Launch',
    description: 'Answer the feedback form and get your Certificate of Participation.',
    images: ['/brand/og.png'],
  },
};

const opensAt = new Date(FEEDBACK.opensAt);
const opensLabel = `${opensAt.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'Asia/Manila' })}, ${opensAt.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila' })}`;

export default async function FeedbackPage() {
  const open = await feedbackAvailable();
  return (
    <>
      <WaterBackground calm />
      <main className={`page page-calm ${cinzel.variable}`}>
        <header className="hero">
          <h1 className="hero-logo">
            <span className="hero-lockup">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={LOCKUP.src} alt="MWSS RO Water Efficiency Program" width={LOCKUP.width} height={LOCKUP.height} />
            </span>
          </h1>

          <p className="launch-badge">
            <Sparkle width={16} height={16} />
            <span>Official Launch</span>
            <Sparkle width={16} height={16} />
          </p>

          <p className="hero-title">
            Feedback at Sertipiko
            <span>Feedback &amp; Certificate of Participation</span>
          </p>

          <ul className="event-chips" aria-label="Event details">
            <li>
              <Calendar />
              {EVENT.dateEn}
            </li>
            <li>
              <Clock />
              {EVENT.time}
            </li>
            <li className={EVENT.venue ? undefined : 'is-tba'}>
              <MapPin />
              {venueEn()}
            </li>
          </ul>

          <ol className="how-steps" aria-label="How it works">
            <li>
              <span>
                <ClipboardList width={18} height={18} />
              </span>
              <b>Sagutan</b>
              <small>Answer 3 short parts</small>
            </li>
            <li>
              <span>
                <Download width={18} height={18} />
              </span>
              <b>I-download</b>
              <small>Get your certificate</small>
            </li>
            <li>
              <span>
                <Mail width={18} height={18} />
              </span>
              <b>Sa email</b>
              <small>A copy comes by email</small>
            </li>
          </ol>
        </header>

        {open ? (
          <FeedbackForm />
        ) : (
          <section className="form-card closed-card">
            <span className="closed-icon" aria-hidden="true">
              <Clock width={28} height={28} />
            </span>
            <h2 className="success-title">Malapit na! (Coming soon)</h2>
            <p className="success-lead">
              Bubuksan ang feedback form sa araw ng paglulunsad, <b>{opensLabel}</b>.
              <span>The feedback form opens on the day of the launch. Come back then to answer it and get your Certificate of Participation.</span>
            </p>
          </section>
        )}

        <footer className="page-foot">
          <p>
            Metropolitan Waterworks and Sewerage System – Regulatory Office
            <span>Water Efficiency Program · Official Launch · 2026</span>
          </p>
        </footer>
      </main>
    </>
  );
}
