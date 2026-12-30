// Settings → Export and delete: your account's state, spreadsheets, and starting again or
// deleting everything (each asks first, in a sheet). Signing out is a row on the Settings hub.
import type { ReactNode } from 'react';
import { account, shownAccount } from '../../lib/sync.ts';
import { openSheet } from '../../lib/ui.ts';
import * as A from '../../lib/actions.ts';
import { SyncNote } from '../../components/SyncBar.tsx';
import { RowBtn } from '../../components/ui.tsx';
import { Reset, Table, Trash } from '../../components/icons.tsx';
import { NavBar } from '../../components/NavBar.tsx';
import { Group, Tile } from './parts.tsx';

const SHEETS: { k: A.CsvKind; l: string }[] = [
  { k: 'lifts', l: 'Lifts' },
  { k: 'weigh', l: 'Weigh-ins' },
  { k: 'meas', l: 'Measurements' },
  { k: 'study', l: 'Study' },
  { k: 'food', l: 'Food' },
  { k: 'habits', l: 'Habits' },
  { k: 'cardio', l: 'Cardio' },
];

export function Data(): ReactNode {
  return (
    <>
      <NavBar title="Export and delete" />
      <section className="group acctnote" aria-label="Your account">
        <SyncNote />
        {account ? <small>Signed in as {shownAccount()}</small> : null}
      </section>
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
        CSV files for Excel, Numbers or Google Sheets. They hold health data; your plan isn't included.
      </small>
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
