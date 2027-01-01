// More: What is kept, where, and who can see it.
import type { ReactNode } from 'react';
import { go } from '../../lib/ui.ts';

import { NavBar } from '../../components/NavBar.tsx';

export function Privacy(): ReactNode {
  return (
    <>
      <NavBar title="Privacy" />
      {/* Five rows to read first (combined review, 14 Dec); the full text follows. */}
      <section className="card" aria-labelledby="pv-sum">
        <h2 id="pv-sum">In short</h2>
        <dl className="privsum">
          <div>
            <dt>What is kept</dt>
            <dd>Your plan, what you log, and your sign-in email.</dd>
          </div>
          <div>
            <dt>Who can see it</dt>
            <dd>You, and the person who runs this Slancio (through Cloudflare, which hosts it).</dd>
          </div>
          <div>
            <dt>What followers see</dt>
            <dd>
              Only what you switch on in What I share, once you approve them. Others see only your name and picture.
            </dd>
          </div>
          <div>
            <dt>Never shared</dt>
            <dd>Your email, weight, measurements, period days and meals. No adverts or trackers.</dd>
          </div>
          <div>
            <dt>Deleting</dt>
            <dd>In Export and delete. Erased at once; Cloudflare's backups keep it up to about 30 days more.</dd>
          </div>
        </dl>
      </section>
      <section className="card">
        <h2>What is kept</h2>
        <small>
          Your email address (from sign-in), your first and last name, sex and month and year of birth (set once, so
          they can’t be changed), your plan (schedule, workouts, meals a day, targets and goal, habits, work hours, wake
          and bed times, and study plans with exam names and dates, hours needed and any extra time), your diet type,
          allergies and foods to leave out, the Lower saturated fat, Less salt and Moderate protein switches, exercises
          you said to avoid, yoga positions to leave out, the names of saved cardio routes, the recipes you save or log,
          and what you log: ticks, days off and why (such as a sick day), meals, workouts, weight, brisk minutes, period
          days if you use that, and measurements. If you keep the calorie calculator’s answers: your height, weight when
          worked out, your day and exercise sessions, and your weight aim and pace, so your targets can be worked out
          again. Turn “Keep these answers” off and they’re not kept.
        </small>
        <h2>My physio’s exercises, if you add them</h2>
        <small>
          The exercises, notes and ticks you add, kept on your account. Never in a share card, the feed, a spreadsheet,
          a calendar file or a notification.
        </small>
        <h2>Notifications, if you switch them on</h2>
        <small>
          For each phone: the reminder times, each habit’s reminder time, which Friends notifications are on, whether
          they are switched off, whether the morning one mentions weigh-in day, the phone's time zone, the dates
          reminders were last sent, and the address and encryption keys its push service (Apple, Google, Mozilla or
          Microsoft, depending on the phone) gave it for notifications. While any of your phones has notifications on:
          the dates and times of your workouts and study blocks for the next 14 days, which days still have something
          left, which are days off, which are weigh-in days not yet weighed, which of each day’s meals you have logged
          or ticked (which meal only, never what you ate), so no reminder comes for a meal already had, which habits are
          on each day’s list (by a code, never their names), and each night's quiet hours. No names, what you ate, or
          weights. Which reminders were sent and when, for 2 days, so the bell can list them. The notification itself
          says only which reminder it is, and a workout's or study block's start time. It is encrypted, so the push
          service can see that one was sent and when, but not what it says.
        </small>
        <h2>Friends, if you use it</h2>
        <small>
          Your first and last name from your plan, the username you choose, your profile picture if you add one, who you
          follow or have asked to follow, who follows you, and anyone you've blocked. People who use this Slancio can
          find you by your name or username and see only your name, username, initial and picture.
        </small>
        <small>
          The people you approve as followers also see what you switch on in What I share, and nothing else: a card for
          the week that your phone makes from your data and sends to the database, with your finished workouts, your top
          sets, and whether you hit your study target or finished a plan or an exam. The database keeps your switches,
          and that card until its week is over. Nothing is shared until you switch it on and save, and your weight,
          measurements, meals and habits are never shared.
        </small>
        <small>
          From that card come posts in your followers' feed (a finished workout, the week's study target hit, a plan or
          exam finished), kept for 8 weeks, with the kudos and comments your followers give them. You can delete any of
          your posts, any comment on them while they're shared, and your own comments anywhere. When you delete a post,
          the database keeps a fingerprint of which post it was for 8 weeks (not what it said), so it isn't posted
          again.
        </small>
        <small>
          Nobody is shown your email address. Someone you block isn't told, and neither of you can find the other. If
          you block someone, the block stays even if they delete their account. If someone blocked you, that block stays
          after you delete. When you change your username, the database keeps the username you gave up, for 30 days, so
          nobody else can take it straight away.
        </small>
        <h2>Shopping lists, if you make one</h2>
        <small>
          Each list's name and items (what to get, any note or amount, whether it is ticked, and who added it), and who
          is on it. A list is only yours until you share it with someone you follow or who follows you; everyone on it
          sees and changes the same list, and sees each other's name, username and picture. Lists never appear in the
          feed. A deleted item is kept for 14 days so everyone's phone hears it went, then removed. If you block
          someone, they come off your lists (and an invite of theirs to a list you're on goes), and you come off any
          other list they are on. If you decline an invite, its owner sees that you declined. If you're taken off a list
          or it is deleted, the database keeps that, with the list's name, for 14 days, so your phone can tell you. When
          you delete your data, your lists go for everyone on them (the database keeps a note for each of them, for 14
          days, that the list was deleted, with its name); you come off other people's lists, and your name goes from
          the items you added to them. This phone keeps a copy of the lists you open, and the last 50 things you added
          (for suggestions), so a list works without signal. The notification, if you switch it on, says only “Shared
          list updated”: never which list, who or what.
        </small>
        <h2>Where</h2>
        <small>
          In a database at Cloudflare, the service that runs Slancio, in an account belonging to the person who set up
          this Slancio for you. This phone also keeps a copy so the app works without signal. It is removed when you
          sign out, and when the app is next opened after 14 days without a connection, unless it holds changes not yet
          saved.
        </small>
        <h2>Who can see it</h2>
        <small>
          You. Other people who use this Slancio cannot see it. The person who runs it can look at the database through
          their Cloudflare account, and Cloudflare stores it for them. Sign-in is handled by Cloudflare Access, which
          records when you sign in, your email and your IP address. When a request is refused or fails, or you delete
          your data, the server logs the kind of request, how it ended and a short code worked out from your email,
          never the email itself. Watch a video opens a YouTube search with the exercise’s name, including names you
          type, so YouTube sees it. Slancio has no adverts, trackers or analytics, and your data is not sold or shared.
        </small>
        <h2>How long</h2>
        <small>
          Until you delete it. Deleting erases it at once, with your week's card, your username, name, follows and
          blocks and what you share. After that the database keeps only your email and a count of how many times you've
          deleted your data, so a phone with an old copy can't bring your data back; your email in any block someone
          else placed on you, so it still applies if you come back; and the username you gave up, for 30 days, so nobody
          else can take it straight away. Once your data is erased, Cloudflare's database recovery (D1 Time Travel) can
          keep it for up to about 30 days before it is gone everywhere.
        </small>
        <h2>Your choices</h2>
        <small>
          Download spreadsheets, or delete everything, in Export and delete. Slancio is general guidance, not medical
          advice.
        </small>
        <button type="button" className="btn tonal" onClick={() => go('more', 'data')}>
          Go to Export and delete
        </button>
      </section>
    </>
  );
}
