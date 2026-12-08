// More: The account, backups, deleting and signing out.
import type { ReactNode } from 'react';
import { today } from '../../../shared/model/dates.ts';
import { account } from '../../lib/sync.ts';
import { hasBloods } from '../../lib/plan.ts';
import { openSheet } from '../../lib/ui.ts';
import * as A from '../../lib/actions.ts';
import { SyncNote } from '../../components/SyncBar.tsx';

import { Back } from './parts.tsx';

const SHEETS: { k: A.CsvKind; l: string }[] = [
  { k: 'lifts', l: 'Lifts' },
  { k: 'weigh', l: 'Weigh-ins' },
  { k: 'study', l: 'Study' },
  { k: 'food', l: 'Food' },
];

export function Data(): ReactNode {
  return (
    <>
      <Back />
      <h1>Backup and restore</h1>
      <section className="card">
        <SyncNote />
        {account ? <small>Signed in as {account}</small> : null}
        <div className="btns fill">
          <button
            type="button"
            className="btn"
            onClick={() => void A.saveFile(`slancio-backup-${today()}.json`, A.backupText())}
          >
            Save a backup file
          </button>
          <button type="button" className="btn ghost" onClick={() => openSheet({ k: 'backup', text: A.backupText() })}>
            Copy as text
          </button>
        </div>
        <button type="button" className="btn ghost" onClick={() => openSheet({ k: 'restore' })}>
          Restore a backup or import a profile
        </button>
        <small>
          A backup file holds your health data (weight, measurements{hasBloods() ? ', blood results' : ''}) as plain
          text. Keep it somewhere private, and don't send it by email.
        </small>
      </section>
      <section className="card">
        <h2>Download as spreadsheets</h2>
        <small>
          What you've logged, as CSV files that open in Excel, Numbers or Google Sheets. Your plan isn't included: use a
          backup for that.
        </small>
        <div className="grid2">
          {SHEETS.map((x) => (
            <button key={x.k} type="button" className="btn ghost" onClick={() => A.saveCsv(x.k)}>
              {x.l}
            </button>
          ))}
        </div>
        <small>Like a backup, these hold health data. Keep them somewhere private.</small>
      </section>
      <section className="card">
        <h2>Share my plan as a profile</h2>
        <small>
          Saves your schedule, workouts, meals and targets as a profile file that someone else can import. Your logged
          days, weight and measurements are not included.
        </small>
        <button
          type="button"
          className="btn ghost"
          onClick={() => void A.saveFile('slancio-profile.json', A.profileText())}
        >
          Export my profile
        </button>
      </section>
      <section className="card">
        <h2>Sign out</h2>
        <small>Signs you out and removes the copy kept on this phone. Everything stays safe in your account.</small>
        <button type="button" className="btn ghost" onClick={() => openSheet({ k: 'signOut' })}>
          Sign out
        </button>
      </section>
      <section className="card">
        <h2>Start again</h2>
        <small>
          Puts the schedule, workouts, meals and targets back to the blank starter plan. Your logged history stays. To
          get your own plan back, restore your setup file.
        </small>
        <button type="button" className="btn ghost" onClick={() => openSheet({ k: 'resetPlan' })}>
          Reset the plan settings
        </button>
      </section>
      <section className="card">
        <h2>Delete all my data</h2>
        <small>
          Permanently removes everything in your account and on this phone. Save a backup first if you want a copy.
        </small>
        <button type="button" className="btn danger ghost" onClick={() => openSheet({ k: 'deleteAll' })}>
          Delete all my data
        </button>
      </section>
    </>
  );
}
