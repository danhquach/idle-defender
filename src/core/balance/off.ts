// Imported first by every wave-path balance file (ID-343): the timed flag now ships on, so these files turn
// it off for their test file and assert it in a file-level `beforeAll`, so a lost or reordered import fails
// loudly instead of replaying the clock. They are the regression net for the wave path (the fallback while
// the flag can still be switched off) until #683 removes it, with this file; the timed twins (`./timed/`)
// are the flag-on proof. The flag is in-memory module state, so it is per test file.
import { beforeAll, expect } from 'vitest';
import { setTimedHordes, timedHordes } from '../timedhorde.ts';

setTimedHordes(false);

beforeAll(() => {
  expect(timedHordes(), 'the timed flag is off in a wave-path file').toBe(false);
});
