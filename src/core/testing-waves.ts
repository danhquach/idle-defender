// Imported first by a unit test about the wave path (ID-343): the timed flag now ships on, so this turns it
// off for the test file and asserts it in a file-level `beforeAll`, so a lost or reordered import fails
// loudly instead of replaying the clock. The mirror of `balance/timed/on.ts`; #683 deletes it with the
// wave tests. The flag is in-memory module state, so it is per test file (Vitest isolates each file).
import { beforeAll, expect } from 'vitest';
import { setTimedHordes, timedHordes } from './timedhorde.ts';

setTimedHordes(false);

beforeAll(() => {
  expect(timedHordes(), 'the timed flag is off in a wave-path test').toBe(false);
});
