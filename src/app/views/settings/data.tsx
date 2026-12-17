// Settings → Backup and export: your account's state, backups, spreadsheets, sharing the plan, and starting again or
// deleting everything (each asks first, in a sheet). Signing out is a row on the Settings hub.
import type { ReactNode } from 'react';
import { today } from '../../../shared/model/dates.ts';
import { account, shownAccount } from '../../lib/sync.ts';
import { hasBloods } from '../../lib/plan.ts';
import { openSheet } from '../../lib/ui.ts';
import * as A from '../../lib/actions.ts';
import { SyncNote } from '../../components/SyncBar.tsx';
import { RowBtn } from '../../components/ui.tsx';
import { Copy, Download, Reset, Share, Table, Trash, Upload } from '../../components/icons.tsx';
import { NavBar } from '../../components/NavBar.tsx';
import { Group, Tile } from './parts.tsx';

const SHEETS: { k: A.CsvKind; l: string }[] = [
  { k: 'lifts', l: 'Lifts' },
  { k: 'weigh', l: 'Weigh-ins' },
  { k: 'study', l: 'Study' },
  { k: 'food', l: 'Food' },
];

export function Data(): ReactNode {
  return (
    <>
      <NavBar title="Backup, export and delete" />
      <section className="group acctnote" aria-label="Your account">
        <SyncNote />
        {account ? <small>Signed in as {shownAccount()}</small> : null}
      </section>
      <Group id="bk-backup" title="Backup">
        <RowBtn
          title="Save a backup file"
          lead={
            <Tile>
              <Download />
            </Tile>
          }
          onClick={() => void A.saveFile(`slancio-backup-${today()}.json`, A.backupText())}
        />
        <RowBtn
          title="Copy as text"
          lead={
            <Tile>
              <Copy />
            </Tile>
          }
          haspopup
          onClick={() => openSheet({ k: 'backup', text: A.backupText() })}
        />
        <RowBtn
          title="Restore a backup or import a profile"
          lead={
            <Tile>
              <Upload />
            </Tile>
          }
          haspopup
          onClick={() => openSheet({ k: 'restore' })}
        />
      </Group>
      <small className="foot">
        A backup holds your health data (weight, measurements{hasBloods() ? ', blood results' : ''}) as plain text. Keep
        it somewhere private, and don't send it by email.
      </small>
      <Group id="bk-csv" title="Download as spreadsheets">
        {SHEETS.map((x) => (
          <RowBtn
            key={x.k}
            title={x.l}
            label={`Download ${x.l.toLowerCase()} as a spreadsheet`}
            lead={
              <Tile>
                <Table />
              </Tile>
            }
            onClick={() => A.saveCsv(x.k)}
          />
        ))}
      </Group>
      <small className="foot">
        CSV files for Excel, Numbers or Google Sheets. Like a backup, they hold health data; your plan isn't included.
      </small>
      <Group id="bk-share" title="Share">
        <RowBtn
          title="Export my profile"
          meta="Your plan, without your logged days or body data"
          lead={
            <Tile>
              <Share />
            </Tile>
          }
          onClick={() => void A.saveFile('slancio-profile.json', A.profileText())}
        />
      </Group>
      <Group id="bk-again" title="Start again">
        <RowBtn
          title="Reset the plan settings"
          meta="Your logged history stays"
          lead={
            <Tile>
              <Reset />
            </Tile>
          }
          haspopup
          onClick={() => openSheet({ k: 'resetPlan' })}
        />
        <RowBtn
          title="Delete all my data"
          bad
          lead={
            <Tile>
              <Trash />
            </Tile>
          }
          haspopup
          onClick={() => openSheet({ k: 'deleteAll' })}
        />
      </Group>
    </>
  );
}
