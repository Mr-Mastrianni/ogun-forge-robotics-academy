import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { PageHero } from '@/components/kamitron/KamitronShell';
import { setPageMeta } from '@/lib/pageMeta';

const UPDATED = 'November 29, 2026';

/** Plain-language privacy policy for kamitron.com and the Ogun Forge Academy. */
export default function Privacy() {
  useEffect(() => {
    setPageMeta({ title: 'Privacy policy · Kamitron', description: 'What kamitron.com collects, why, and how to have it deleted.', path: '/privacy' });
  }, []);
  return (
    <>
      <PageHero glyph="eye" kicker="Privacy policy" title="What we collect, and what we do not."
        lead={`Kamitron collects as little as it can. This page explains exactly what that is. Last updated ${UPDATED}.`} />
      <div className="kp">
        <section className="kp-sec">
          <div className="kp-grid g2">
            <article className="kp-card">
              <h2 className="kp-h">When you apply</h2>
              <p>The application asks for your name, email, age range, the path that interests you, your experience, the hours you can give and why you want to join. Location, a link to your work and how you heard about us are optional. Applicants aged 13 to 17 also give a parent or guardian’s name and email. Only Kamitron admins see applications, and we use them to decide on membership and to support you once you join.</p>
            </article>
            <article className="kp-card">
              <h2 className="kp-h">Your account</h2>
              <p>Sign-in is handled by Clerk, an account service, which stores your email address and sign-in details. We never see your password.</p>
            </article>
            <article className="kp-card">
              <h2 className="kp-h">Your progress</h2>
              <p>If you are a member, your progress is saved to your account so it follows you across devices: lessons read, quiz and trial scores, lab challenges, flashcards reviewed, saved builds, your path, your goal and your pace. Kamitron admins can see it, so we can see what stage you are at, check in and help. If you are not a member, your progress stays in your browser and is never sent to us.</p>
            </article>
            <article className="kp-card">
              <h2 className="kp-h">Reminders and messages</h2>
              <p>Members get messages in their portal and by email: application decisions, tasks, reminders when you fall behind or stall, and notes from Kamitron. You can turn reminder emails off in your portal at any time. Emails are delivered by Resend.</p>
            </article>
            <article className="kp-card">
              <h2 className="kp-h">When you contact us or join the waitlist</h2>
              <p>The contact form sends us your name, email address, subject, message and topic, and we use them only to reply. Waitlist emails are used to tell you about launches, workshops and community news, and every one says how to stop receiving them.</p>
            </article>
            <article className="kp-card">
              <h2 className="kp-h">No tracking, no selling</h2>
              <p>The site has no advertising, no tracking cookies and no third-party analytics. We do not sell or rent your information, and we share it only with the services that run the site, as described here, or when the law requires it.</p>
            </article>
            <article className="kp-card">
              <h2 className="kp-h">Hosting and storage</h2>
              <p>kamitron.com is hosted by Vercel, and member data is stored in a Neon database. Like any web host, Vercel processes technical request data, such as IP addresses, to deliver pages and protect the site from abuse.</p>
            </article>
            <article className="kp-card">
              <h2 className="kp-h">Younger learners</h2>
              <p>Membership is for ages 13 and up, and members under 18 need a parent or guardian’s agreement. If you are under 13, please ask a parent or guardian to email us. Lesson 1 and the free labs need no account at all.</p>
            </article>
          </div>
        </section>
        <section className="kp-sec">
          <div className="kp-callout">
            <h2>See or delete your information</h2>
            <p>Email <a href="mailto:hello@kamitron.com">hello@kamitron.com</a> to see what we hold about you, correct it, or close your account and have your application and progress deleted. If this policy changes, we will update the date at the top of this page.</p>
            <div className="kp-actions"><Link className="sg-secondary" to="/contact">Contact Kamitron</Link></div>
          </div>
        </section>
      </div>
    </>
  );
}
