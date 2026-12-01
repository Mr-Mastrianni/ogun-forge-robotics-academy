import { useEffect, useRef, useState, type MouseEvent, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { PageHero } from '@/components/kamitron/KamitronShell';
import { setPageMeta } from '@/lib/pageMeta';
import { KAMITRON_PAGES } from '@/content/kamitron';
import factory from '@/content/kamitron/factory.html?raw';
import about from '@/content/kamitron/about.html?raw';
import services from '@/content/kamitron/services.html?raw';
import community from '@/content/kamitron/community.html?raw';
import contact from '@/content/kamitron/contact.html?raw';

const CONTENT: Record<string, string> = { factory, about, services, community, contact };

export default function Kamitron() {
  const location = useLocation();
  const navigate = useNavigate();
  const container = useRef<HTMLDivElement>(null);
  const page = KAMITRON_PAGES.find(p => p.path === location.pathname) ?? KAMITRON_PAGES[0];
  const [copyStatus, setCopyStatus] = useState('');
  const [sections, setSections] = useState<{ id: string; label: string }[]>([]);

  // "On this page": one jump link per titled section, so long pages are quick to scan on a phone.
  useEffect(() => {
    const found = [...(container.current?.querySelectorAll<HTMLElement>('section.kp-sec') ?? [])].flatMap(sec => {
      const h2 = sec.querySelector('h2');
      const label = h2?.textContent?.trim();
      if (!label) return [];
      if (!sec.id) sec.id = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      return [{ id: sec.id, label }];
    });
    setSections(found);
  }, [page.key]);

  useEffect(() => {
    setPageMeta({ title: `${page.title} · Kamitron`, description: page.lead, path: page.path });
    const service = new URLSearchParams(location.search).get('service');
    const select = container.current?.querySelector<HTMLSelectElement>('#serviceType');
    if (service && select) select.value = service;
  }, [page, location.search, location.hash]);

  async function click(event: MouseEvent<HTMLDivElement>) {
    const target = event.target as Element;
    const copy = target.closest<HTMLButtonElement>('[data-copy]');
    if (copy) {
      try { await navigator.clipboard.writeText(copy.dataset.copy ?? ''); setCopyStatus('Email address copied.'); }
      catch { setCopyStatus('Email hello@kamitron.com'); }
      return;
    }
    const a = target.closest<HTMLAnchorElement>('a[href]');
    if (a && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && event.button === 0 && !a.target) {
      const href = a.getAttribute('href')!;
      if (href.startsWith('/') || href.startsWith('#')) {
        event.preventDefault(); navigate(href.startsWith('#') ? location.pathname + href : href);
      }
    }
  }

  async function submit(event: FormEvent<HTMLDivElement>) {
    const form = event.target as HTMLFormElement;
    if (!form.matches('form[data-form]')) return;
    event.preventDefault();
    if (!form.reportValidity()) return;
    const button = form.querySelector<HTMLButtonElement>('[type="submit"]');
    if (button?.disabled) return;
    const status = form.querySelector<HTMLElement>('[role="status"]');
    const setStatus = (text: string) => { if (status) status.textContent = text; };
    const body = Object.fromEntries(new FormData(form).entries());
    if (button) button.disabled = true;
    setStatus('Sending…');
    try {
      const response = await fetch('/api/contact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, kind: form.dataset.form }), signal: AbortSignal.timeout(20000) });
      const result = await response.json();
      if (response.ok && result.ok) { setStatus(form.dataset.form === 'waitlist' ? 'You are on the list. Welcome to the Hive.' : 'Message sent. We will be in touch soon.'); form.reset(); }
      else setStatus(`${result.error || 'Could not send your message.'} Email hello@kamitron.com to reach us directly.`);
    } catch { setStatus('Could not reach the server. Please email hello@kamitron.com.'); }
    finally { if (button) button.disabled = false; }
  }

  return <>
    <PageHero glyph={page.glyph} kicker={page.kicker} title={page.heading} lead={page.lead}>
      {page.actions.map(([href, label], i) => <Link key={href} className={i === 0 ? 'sg-cta' : 'sg-secondary'} to={href.startsWith('#') ? page.path + href : href}>{label}</Link>)}
    </PageHero>
    {sections.length >= 3 && (
      <nav className="kp-toc" aria-label="On this page">
        <span className="kp-toc-label">On this page</span>
        <ul>{sections.map(s => <li key={s.id}><Link to={`${page.path}#${s.id}`}>{s.label}</Link></li>)}</ul>
      </nav>
    )}
    <p role="status" className="kp-copy-status">{copyStatus}</p>
    {/* Static, reviewed repository content; scripts, event attributes and source styles were removed during migration. */}
    <div key={page.key} ref={container} className="kp" onClick={click} onSubmit={submit} dangerouslySetInnerHTML={{ __html: CONTENT[page.key] }} />
  </>;
}
