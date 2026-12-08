// More: What is kept, where, and who can see it.
import type { ReactNode } from 'react';
import { go } from '../../lib/ui.ts';
import { hasBloods } from '../../lib/plan.ts';

import { Back } from './parts.tsx';

export function Privacy(): ReactNode {
  const bloods = hasBloods();
  return (
    <>
      <Back />
      <h1>Your data and privacy</h1>
      <section className="card">
        <h2>What is kept</h2>
        <small>
          Your email address (from sign-in), your plan (schedule, workouts, meals, targets and goal), and what you log:
          ticks, meals, workouts, weight, brisk minutes, period days if you use that, measurements,{' '}
          {bloods
            ? 'the dates you took photos (not the photos), and blood results with any notes'
            : 'and the dates you took photos (not the photos)'}
          .
        </small>
        <h2>Reminders, if you switch them on</h2>
        <small>
          For each phone: the reminder times, the phone's time zone, the dates reminders were last sent, and the address
          and encryption keys its push service (Apple, Google, Mozilla or Microsoft, depending on the phone) gave it for
          notifications. The notification itself says only that it is time to look at your plan. It is encrypted, so the
          push service can see that one was sent and when, but not what it says.
        </small>
        <h2>Where</h2>
        <small>
          In a database at Cloudflare, the service that runs Slancio, in an account belonging to the person who set up
          this Slancio for you. This phone also keeps a copy so the app works without signal. It is removed when you
          sign out, and after 14 days without a connection.
        </small>
        <h2>Who can see it</h2>
        <small>
          You. Other people who use this Slancio cannot see it. The person who runs it can look at the database through
          their Cloudflare account, and Cloudflare stores it for them. Sign-in is handled by Cloudflare Access, which
          records when you sign in, your email and your IP address. Slancio has no adverts, trackers or analytics, and
          your data is not sold or shared.
        </small>
        <h2>How long</h2>
        <small>Until you delete it.</small>
        <h2>Your choices</h2>
        <small>
          Download everything as a backup file, or delete everything, in Backup and restore. Slancio is general
          guidance, not medical advice.
        </small>
        <button type="button" className="btn ghost" onClick={() => go('more', 'data')}>
          Go to Backup and restore
        </button>
      </section>
    </>
  );
}
