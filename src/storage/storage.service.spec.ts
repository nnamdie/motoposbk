import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';

import { MAX_IMAGE_BYTES, StorageService } from './storage.service';

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');

describe('StorageService (local driver)', () => {
  let dir: string;
  let service: StorageService;

  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'epos-storage-'));
    const values: Record<string, string> = {
      STORAGE_DRIVER: 'local',
      UPLOAD_DIR: dir,
      APP_URL: 'http://shop.test',
    };

    service = new StorageService({
      get: (key: string, fallback?: any) => values[key] ?? fallback,
    } as unknown as ConfigService);
  });

  afterEach(() => fs.rm(dir, { recursive: true, force: true }));

  const file = (buffer: Buffer, mimetype = 'image/png') => ({
    buffer,
    mimetype,
    size: buffer.length,
  });

  it('stores a real PNG under the business folder and returns its URL', async () => {
    const url = await service.uploadImage(file(PNG), 'ABC123', 'items');

    expect(url).toMatch(
      /^http:\/\/shop\.test\/uploads\/ABC123\/items\/.+\.png$/,
    );
    const key = service.keyFromUrl(url)!;

    await expect(fs.readFile(path.join(dir, key))).resolves.toEqual(PNG);
  });

  it('rejects a file whose bytes do not match its claimed type', async () => {
    await expect(
      service.uploadImage(file(Buffer.from('<script>')), 'ABC123', 'items'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects unsupported types and oversized files', async () => {
    await expect(
      service.uploadImage(file(PNG, 'image/gif'), 'ABC123', 'items'),
    ).rejects.toThrow('Only JPEG, PNG or WebP');
    await expect(
      service.uploadImage(
        { ...file(PNG), size: MAX_IMAGE_BYTES + 1 },
        'ABC123',
        'items',
      ),
    ).rejects.toThrow('5MB');
  });

  it('never deletes another business’ files', async () => {
    const url = await service.uploadImage(file(PNG), 'OTHER1', 'items');

    await service.deleteByUrl(url, 'ABC123');
    await expect(
      fs.access(path.join(dir, service.keyFromUrl(url)!)),
    ).resolves.toBeUndefined();

    await service.deleteByUrl(url, 'OTHER1');
    await expect(
      fs.access(path.join(dir, service.keyFromUrl(url)!)),
    ).rejects.toBeTruthy();
  });
});
