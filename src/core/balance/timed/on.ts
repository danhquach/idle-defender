// Imported first by every timed twin (ID-341): turns the timed flag on for the test file and
// asserts it in a file-level `beforeAll`, so a lost or reordered import fails loudly instead of
// replaying the wave path. The flag is in-memory module state (`setTimedHordes`), so it is per
// test file: Vitest runs each file in its own module graph, which this import cannot leak out of.
import { beforeAll, expect } from 'vitest';
import { setTimedHordes, timedHordes } from '../../timedhorde.ts';

setTimedHordes(true);

beforeAll(() => {
  expect(timedHordes(), 'the timed flag is on in a twin').toBe(true);
});
