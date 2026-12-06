import { afterEach, expect, it, vi } from 'vitest';

const fsMocks = vi.hoisted(() => ({
  stat: vi.fn(),
  readdir: vi.fn(),
  realpath: vi.fn(),
  readFile: vi.fn(),
}));

vi.mock('node:fs/promises', () => fsMocks);

import { listLocalVolumes } from './local-volumes';

function resetFsMocks() {
  const enoent = () => Promise.reject(Object.assign(new Error('ENOENT'), { code: 'ENOENT' }));
  fsMocks.stat.mockReset().mockImplementation(enoent);
  fsMocks.readdir.mockReset().mockImplementation(enoent);
  fsMocks.realpath.mockReset().mockImplementation(async (path: string) => path);
  fsMocks.readFile.mockReset().mockImplementation(enoent);
}

afterEach(() => {
  vi.restoreAllMocks();
});

it('probes accessible Windows drive roots using fs stat', async () => {
  resetFsMocks();
  vi.spyOn(process, 'platform', 'get').mockReturnValue('win32');
  const existing = new Set(['C:\\', 'D:\\', 'Z:\\']);
  fsMocks.stat.mockImplementation(async (path: string) => {
    if (!existing.has(path)) throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
    return { isDirectory: () => true };
  });
  expect(await listLocalVolumes()).toEqual(['C:\\', 'D:\\', 'Z:\\']);
});

it('discovers macOS volumes while skipping symlinks to root and degrading on errors', async () => {
  resetFsMocks();
  vi.spyOn(process, 'platform', 'get').mockReturnValue('darwin');
  fsMocks.readdir.mockResolvedValue([
    { name: 'Macintosh HD', isSymbolicLink: () => true },
    { name: 'Backup', isSymbolicLink: () => false },
    { name: 'Data Disk', isSymbolicLink: () => false },
    { name: 'not-a-dir', isSymbolicLink: () => false },
  ]);
  fsMocks.realpath.mockImplementation(async (path: string) =>
    path === '/Volumes/Macintosh HD' ? '/' : path,
  );
  fsMocks.stat.mockImplementation(async (path: string) => ({
    isDirectory: () => path !== '/Volumes/not-a-dir',
  }));
  expect(await listLocalVolumes()).toEqual(['/', '/Volumes/Backup', '/Volumes/Data Disk']);

  resetFsMocks();
  expect(await listLocalVolumes()).toEqual(['/']);
});

it('discovers Linux user mount points from /proc/mounts and unescapes octal sequences', async () => {
  resetFsMocks();
  vi.spyOn(process, 'platform', 'get').mockReturnValue('linux');
  const procMounts = [
    '/dev/nvme0n1p2 / ext4 rw,relatime 0 0',
    'tmpfs /run/media/alice/ephemeral tmpfs rw 0 0',
    '/dev/sdb1 /media/alice/My\\040Drive exfat rw 0 0',
    '/dev/sdc1 /mnt/backup ext4 rw 0 0',
    'overlay /mnt/overlay overlay rw 0 0',
    '/dev/sdd1 /run/media/alice/USB\\040Key vfat rw 0 0',
  ].join('\n');
  fsMocks.readFile.mockResolvedValue(procMounts);

  expect(await listLocalVolumes()).toEqual([
    '/',
    '/media/alice/My Drive',
    '/mnt/backup',
    '/run/media/alice/USB Key',
  ]);

  resetFsMocks();
  expect(await listLocalVolumes()).toEqual(['/']);
});

it('honors pre-aborted signals', async () => {
  resetFsMocks();
  vi.spyOn(process, 'platform', 'get').mockReturnValue('win32');
  await expect(listLocalVolumes(AbortSignal.abort())).rejects.toMatchObject({
    code: 'Cancelled',
  });
});
