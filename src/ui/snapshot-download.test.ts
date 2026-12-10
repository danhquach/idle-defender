// @vitest-environment jsdom
// The snapshot download (ID-372): a local Blob link, clicked and removed at once, the object URL
// revoked a moment later.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { downloadSnapshot } from './snapshot.ts';

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('downloadSnapshot (ID-372)', () => {
  it('clicks a download link for the file, leaves none in the page, and revokes the URL after 1 s', () => {
    const create = vi.fn(() => 'blob:snap-1');
    const revoke = vi.fn();
    vi.stubGlobal('URL', { createObjectURL: create, revokeObjectURL: revoke });
    const links: { download: string; href: string | null }[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      links.push({ download: this.download, href: this.getAttribute('href') });
    });
    downloadSnapshot(document, { schemaVersion: 1 }, 'file.json');
    expect(create).toHaveBeenCalledOnce();
    expect(links).toEqual([{ download: 'file.json', href: 'blob:snap-1' }]);
    expect(document.querySelector('a[download]')).toBeNull();
    expect(revoke).not.toHaveBeenCalled();
    vi.advanceTimersByTime(999);
    expect(revoke).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:snap-1');
  });
});
