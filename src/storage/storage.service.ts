import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { S3 } from 'aws-sdk';
import { randomUUID } from 'crypto';
import { promises as fs } from 'fs';
import * as path from 'path';

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const IMAGE_TYPES: Record<
  string,
  { ext: string; magic: (b: Buffer) => boolean }
> = {
  'image/jpeg': { ext: 'jpg', magic: (b) => b[0] === 0xff && b[1] === 0xd8 },
  'image/png': {
    ext: 'png',
    magic: (b) => b.subarray(0, 4).toString('hex') === '89504e47',
  },
  'image/webp': {
    ext: 'webp',
    magic: (b) =>
      b.subarray(0, 4).toString() === 'RIFF' &&
      b.subarray(8, 12).toString() === 'WEBP',
  },
};

export interface UploadedImage {
  buffer: Buffer;
  mimetype: string;
  size: number;
  originalname?: string;
}

/**
 * Stores uploaded files either in an S3 compatible bucket (AWS, MinIO,
 * DigitalOcean Spaces...) or on local disk for development.
 * STORAGE_DRIVER=s3|local (default: local).
 */
@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly driver: 's3' | 'local';
  private s3?: S3;

  constructor(private readonly config: ConfigService) {
    this.driver =
      this.config.get('STORAGE_DRIVER', 'local') === 's3' ? 's3' : 'local';
  }

  get localDir(): string {
    return path.resolve(this.config.get('UPLOAD_DIR', 'uploads'));
  }

  get usesLocalDisk(): boolean {
    return this.driver === 'local';
  }

  /** Validates type, size and file signature, then stores the image */
  async uploadImage(
    file: UploadedImage | undefined,
    businessGgId: string,
    folder: string,
  ): Promise<string> {
    if (!file?.buffer?.length) {
      throw new BadRequestException('Attach an image in the "file" field');
    }
    if (file.size > MAX_IMAGE_BYTES) {
      throw new BadRequestException('Images must be 5MB or smaller');
    }

    const type = IMAGE_TYPES[file.mimetype];

    if (!type || !type.magic(file.buffer)) {
      throw new BadRequestException(
        'Only JPEG, PNG or WebP images are allowed',
      );
    }

    const key = `${businessGgId}/${folder}/${randomUUID()}.${type.ext}`;

    return this.put(key, file.buffer, file.mimetype);
  }

  async put(key: string, body: Buffer, contentType: string): Promise<string> {
    if (this.driver === 's3') {
      await this.client()
        .putObject({
          Bucket: this.bucket,
          Key: key,
          Body: body,
          ContentType: contentType,
          CacheControl: 'public, max-age=31536000, immutable',
        })
        .promise();
    } else {
      const target = path.join(this.localDir, key);

      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.writeFile(target, body);
    }

    return `${this.publicBaseUrl}/${key}`;
  }

  /**
   * Deletes a file we previously stored. URLs that do not belong to this
   * storage (e.g. images linked from elsewhere) are ignored.
   */
  async deleteByUrl(url: string | undefined, businessGgId: string) {
    const key = this.keyFromUrl(url);

    // never touch another tenant's files
    if (!key || !key.startsWith(`${businessGgId}/`) || key.includes('..')) {
      return;
    }

    try {
      if (this.driver === 's3') {
        await this.client()
          .deleteObject({ Bucket: this.bucket, Key: key })
          .promise();
      } else {
        await fs.rm(path.join(this.localDir, key), { force: true });
      }
    } catch (e) {
      this.logger.warn(`Could not delete ${key}: ${(e as Error).message}`);
    }
  }

  keyFromUrl(url?: string): string | undefined {
    const base = `${this.publicBaseUrl}/`;

    return url?.startsWith(base) ? url.slice(base.length) : undefined;
  }

  private get bucket(): string {
    return this.config.get('AWS_S3_BUCKET', 'epos-uploads');
  }

  private get publicBaseUrl(): string {
    if (this.driver === 's3') {
      const explicit = this.config.get<string>('AWS_S3_PUBLIC_URL');

      if (explicit) return explicit.replace(/\/$/, '');

      const endpoint = this.config.get<string>('AWS_S3_ENDPOINT');

      return endpoint
        ? `${endpoint.replace(/\/$/, '')}/${this.bucket}`
        : `https://${this.bucket}.s3.${this.config.get('AWS_REGION', 'us-east-1')}.amazonaws.com`;
    }

    const appUrl = this.config
      .get<string>(
        'APP_URL',
        `http://localhost:${this.config.get('PORT', 3011)}`,
      )
      .replace(/\/$/, '');

    return `${appUrl}/uploads`;
  }

  private client(): S3 {
    if (!this.s3) {
      const endpoint = this.config.get<string>('AWS_S3_ENDPOINT');

      this.s3 = new S3({
        region: this.config.get('AWS_REGION', 'us-east-1'),
        accessKeyId: this.config.get('AWS_ACCESS_KEY_ID'),
        secretAccessKey: this.config.get('AWS_SECRET_ACCESS_KEY'),
        ...(endpoint && { endpoint }),
        s3ForcePathStyle:
          this.config.get('AWS_S3_FORCE_PATH_STYLE', 'false') === 'true',
        signatureVersion: 'v4',
      });
    }
    return this.s3;
  }
}
