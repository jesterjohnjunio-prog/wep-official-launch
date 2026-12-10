'use client';

import { useCallback, useEffect, useState } from 'react';
import { Alert, Check, Mail, Users } from '../Icons';

interface Settings {
  onsiteLimit: number | null;
  onlineLink: string;
}
interface Onsite {
  limit: number | null;
  taken: number | null;
  left: number | null;
  full: boolean;
}
type Note = { ok: boolean; text: string } | null;

const fmt = (n: number) => n.toLocaleString('en-PH');

/**
 * Onsite & online: the onsite limit (when it is reached the registration form offers Online only),
 * the online link, and emailing that link to the barangays attending online.
 * pendingLink: online barangays that have not been sent the link yet (from the dashboard's data).
 */
export default function AttendanceSettings({
  pendingLink,
  onlineBarangays,
  onChanged,
  onLimit,
}: {
  pendingLink: number;
  onlineBarangays: number;
  onChanged: () => void;
  /** Tells the dashboard the onsite limit, for its meter. */
  onLimit: (limit: number | null) => void;
}) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [onsite, setOnsite] = useState<Onsite | null>(null);
  const [limit, setLimit] = useState('');
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState<'' | 'limit' | 'link' | 'send'>('');
  const [note, setNote] = useState<{ limit: Note; link: Note; send: Note }>({ limit: null, link: null, send: null });
  const [loadError, setLoadError] = useState('');

  const apply = (s: Settings, o: Onsite) => {
    onLimit(s.onsiteLimit);
    setSettings(s);
    setOnsite(o);
    setLimit(s.onsiteLimit == null ? '' : String(s.onsiteLimit));
    setLink(s.onlineLink);
  };

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/settings', { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || 'Could not load the settings.');
      apply(json.settings, json.onsite);
      setLoadError('');
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'Could not load the settings.');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function save(kind: 'limit' | 'link', body: object) {
    setBusy(kind);
    setNote((n) => ({ ...n, [kind]: null }));
    try {
      const res = await fetch('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || 'Could not save.');
      apply(json.settings, json.onsite);
      setNote((n) => ({ ...n, [kind]: { ok: true, text: 'Saved. The registration form uses it within a few seconds.' } }));
    } catch (e) {
      setNote((n) => ({ ...n, [kind]: { ok: false, text: e instanceof Error ? e.message : 'Could not save.' } }));
    } finally {
      setBusy('');
    }
  }

  async function sendLink(resend: boolean) {
    const count = resend ? onlineBarangays : pendingLink;
    const question = resend
      ? `Email the online link again to all ${fmt(count)} online barangay${count === 1 ? '' : 's'}?`
      : `Email the online link to ${fmt(count)} online barangay${count === 1 ? '' : 's'} that haven't received it?`;
    if (!window.confirm(question)) return;
    setBusy('send');
    setNote((n) => ({ ...n, send: { ok: true, text: 'Sending…' } }));
    const startedAt = new Date().toISOString();
    let total = 0;
    const failed: string[] = [];
    try {
      for (let round = 0; round < 60; round++) {
        const res = await fetch('/api/online-link', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(resend ? { resendBefore: startedAt } : {}),
        });
        const json = (await res.json()) as { sent?: number; remaining?: number; failed?: { barangay: string; message: string }[]; message?: string };
        if (!res.ok) throw new Error(json.message || 'Could not send the link.');
        total += json.sent ?? 0;
        for (const f of json.failed ?? []) failed.push(`${f.barangay}: ${f.message}`);
        setNote((n) => ({ ...n, send: { ok: true, text: `Sent ${fmt(total)} so far…` } }));
        // done, or only the ones that keep failing are left
        if (!json.remaining || !json.sent) break;
      }
      setNote((n) => ({
        ...n,
        send: {
          ok: failed.length === 0,
          text: `Emailed the link to ${fmt(total)} barangay${total === 1 ? '' : 's'}.${failed.length ? ` Not sent: ${failed.slice(0, 3).join('; ')}${failed.length > 3 ? '…' : ''}` : ''}`,
        },
      }));
    } catch (e) {
      setNote((n) => ({ ...n, send: { ok: false, text: `${e instanceof Error ? e.message : 'Could not send the link.'}${total ? ` (${fmt(total)} were sent.)` : ''}` } }));
    } finally {
      setBusy('');
      onChanged();
    }
  }

  const status = (n: Note) =>
    n && (
      <p className={`status ${n.ok ? 'status-good' : 'status-warning'} settings-note`} role="status">
        {n.ok ? <Check width={13} height={13} /> : <Alert width={13} height={13} />}
        {n.text}
      </p>
    );

  return (
    <section className="card settings-card no-print" aria-label="Onsite and online settings">
      <header className="card-head">
        <h2>Onsite &amp; online</h2>
        <p>Barangays choose Onsite (QR ticket at the door) or Online (link by email). Changes reach the registration form within a few seconds.</p>
      </header>
      {loadError && (
        <p className="status status-warning settings-note">
          <Alert width={13} height={13} />
          {loadError}
        </p>
      )}
      <div className="settings-grid">
        <form
          className="setting"
          onSubmit={(e) => {
            e.preventDefault();
            void save('limit', { onsiteLimit: limit.trim() === '' ? null : Number(limit) });
          }}
        >
          <label htmlFor="onsite-limit" className="setting-label">
            Onsite limit (pax)
            <small>Leave empty for no limit. When it is reached, the form offers Online only.</small>
          </label>
          <div className="setting-row">
            <input
              id="onsite-limit"
              type="number"
              min={0}
              step={1}
              inputMode="numeric"
              placeholder="No limit"
              value={limit}
              onChange={(e) => setLimit(e.target.value)}
            />
            <button type="submit" className="btn-mini btn-mini-solid" disabled={busy !== '' || !settings}>
              {busy === 'limit' ? 'Saving…' : 'Save'}
            </button>
          </div>
          {onsite && (
            <p className={`setting-status${onsite.full ? ' is-full' : ''}`}>
              <Users width={15} height={15} />
              {onsite.limit == null
                ? 'No limit: onsite stays open.'
                : onsite.full
                  ? `Full: ${fmt(onsite.taken ?? 0)} of ${fmt(onsite.limit)} onsite. The form now offers Online only.`
                  : `${fmt(onsite.taken ?? 0)} of ${fmt(onsite.limit)} onsite · ${fmt(onsite.left ?? 0)} seat${onsite.left === 1 ? '' : 's'} left`}
            </p>
          )}
          {status(note.limit)}
        </form>

        <form
          className="setting"
          onSubmit={(e) => {
            e.preventDefault();
            void save('link', { onlineLink: link });
          }}
        >
          <label htmlFor="online-link" className="setting-label">
            Online link
            <small>Zoom, Google Meet, Teams or a livestream. Until it is set, online registrants are told it will follow by email.</small>
          </label>
          <div className="setting-row">
            <input id="online-link" type="url" placeholder="https://…" value={link} onChange={(e) => setLink(e.target.value)} />
            <button type="submit" className="btn-mini btn-mini-solid" disabled={busy !== '' || !settings}>
              {busy === 'link' ? 'Saving…' : 'Save'}
            </button>
          </div>
          <p className="setting-status">
            <Mail width={15} height={15} />
            {settings?.onlineLink ? 'Set: new online registrants get it at once.' : 'Not set yet.'}
          </p>
          {status(note.link)}
        </form>

        <div className="setting">
          <p className="setting-label">
            Email the link
            <small>Sends online barangays their pass with the link (to the focal person, copying the barangay email).</small>
          </p>
          <p className="setting-status">
            <Users width={15} height={15} />
            {fmt(onlineBarangays)} online barangay{onlineBarangays === 1 ? '' : 's'} · {fmt(pendingLink)} not sent the link yet
          </p>
          <div className="setting-row">
            <button
              type="button"
              className="btn-mini btn-mini-solid"
              disabled={busy !== '' || !settings?.onlineLink || pendingLink === 0}
              onClick={() => void sendLink(false)}
            >
              <Mail width={15} height={15} />
              {busy === 'send' ? 'Sending…' : `Email the link to ${fmt(pendingLink)}`}
            </button>
            <button type="button" className="btn-mini" disabled={busy !== '' || !settings?.onlineLink || onlineBarangays === 0} onClick={() => void sendLink(true)}>
              Send to all again
            </button>
          </div>
          {status(note.send)}
        </div>
      </div>
    </section>
  );
}
