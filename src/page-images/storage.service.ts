import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { randomBytes } from 'crypto';
import * as fs from 'fs';
import * as path from 'path';

// Image upload RULE (decided 2026-10-07): uploaded page images go to
// Cloudflare R2 (S3-compatible API, public via assets.openinkhub.io) - never
// to the app's local disk, which Hostinger wipes on every deploy.
//
//   Object key : page-images/{customerId}/{timestamp}-{safe-filename}
//   Public URL : {R2_PUBLIC_URL}/{key}
//
// Required environment variables (Hostinger -> Environment Variables):
//   R2_ACCOUNT_ID         Cloudflare account id (or set R2_ENDPOINT instead)
//   R2_ACCESS_KEY_ID      R2 API token (Object Read & Write) access key
//   R2_SECRET_ACCESS_KEY  R2 API token secret
//   R2_BUCKET             bucket name
//   R2_PUBLIC_URL         public base URL, e.g. https://assets.openinkhub.io
//
// PRIVATE DOCUMENTS (decided 2026-12-03): images (page-images, audit-screenshots) are the only files on the
// public domain. Every internal document (invoices, audit evidence files) goes to a SEPARATE private bucket
// that has no public access and no custom domain, and is read only through the app's signed links:
//   R2_PRIVATE_BUCKET     private bucket name (same R2 credentials; the token needs Object Read & Write on it)
// If R2_PRIVATE_BUCKET is missing, document uploads are REFUSED (fail closed) - they never fall back to the public bucket.
// If these are missing, uploads are REFUSED with a clear error. Local disk is
// only used when UPLOAD_BACKEND=local is set explicitly (local development).
export type StorageBackend = 'r2' | 'local' | 'unconfigured';

// Folders that hold internal documents. They live only in the private bucket.
export const PRIVATE_FOLDERS = ['invoices', 'audit-evidence'];
export function isPrivateFolder(folder: string): boolean {
  return PRIVATE_FOLDERS.includes(folder);
}
export function isPrivateKey(key: string | null | undefined): boolean {
  return !!key && isPrivateFolder(key.split('/')[0]);
}
// Value stored in a row's url column for a private file (never a web address).
export const PRIVATE_URL_PREFIX = 'private:';

const LOCAL_DIR =
  process.env.UPLOAD_DIR || path.join(process.cwd(), 'uploads', 'page-images');

// Local-disk (dev only) folder for a given logical folder.
function localBase(folder: string): string {
  return folder === 'page-images' ? LOCAL_DIR : path.join(path.dirname(LOCAL_DIR), folder);
}

@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private client: S3Client | null = null;

  private r2Configured(): boolean {
    const e = process.env;
    return !!(
      (e.R2_ENDPOINT || e.R2_ACCOUNT_ID) &&
      e.R2_ACCESS_KEY_ID &&
      e.R2_SECRET_ACCESS_KEY &&
      e.R2_BUCKET &&
      e.R2_PUBLIC_URL
    );
  }

  privateConfigured(): boolean {
    const e = process.env;
    return !!((e.R2_ENDPOINT || e.R2_ACCOUNT_ID) && e.R2_ACCESS_KEY_ID && e.R2_SECRET_ACCESS_KEY && e.R2_PRIVATE_BUCKET);
  }

  private bucketFor(folderOrKey: string): string {
    return isPrivateFolder(folderOrKey.split('/')[0]) ? (process.env.R2_PRIVATE_BUCKET as string) : (process.env.R2_BUCKET as string);
  }

  backend(): StorageBackend {
    if (this.r2Configured()) return 'r2';
    if (process.env.UPLOAD_BACKEND === 'local') return 'local';
    return 'unconfigured';
  }

  private getClient(): S3Client {
    if (!this.client) {
      const e = process.env;
      this.client = new S3Client({
        region: 'auto',
        endpoint: e.R2_ENDPOINT || `https://${e.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
        credentials: {
          accessKeyId: e.R2_ACCESS_KEY_ID as string,
          secretAccessKey: e.R2_SECRET_ACCESS_KEY as string,
        },
      });
    }
    return this.client;
  }

  // Returns the public URL plus the storage key (null for local disk).
  async put(
    customerId: string,
    originalName: string,
    buffer: Buffer,
    contentType: string,
    folder = 'page-images',
  ): Promise<{ url: string; storageKey: string | null; filename: string }> {
    const backend = this.backend();
    const priv = isPrivateFolder(folder);
    // Document names carry a random token so they cannot be guessed from the customer id and date.
    const token = folder === 'page-images' ? '' : `${randomBytes(8).toString('hex')}-`;
    const filename = `${Date.now()}-${token}${originalName.replace(/[^a-zA-Z0-9.\-_]/g, '_')}`;
    const key = `${folder}/${customerId}/${filename}`;
    if (backend === 'r2') {
      if (priv && !this.privateConfigured()) {
        throw new BadRequestException(
          'Private document storage is not configured. Create a private R2 bucket (no public access) and set R2_PRIVATE_BUCKET in the server environment. ' +
            'Documents are never stored in the public bucket.',
        );
      }
      await this.getClient().send(
        new PutObjectCommand({
          Bucket: this.bucketFor(key),
          Key: key,
          Body: buffer,
          ContentType: contentType,
          CacheControl: priv ? 'private, no-store' : 'public, max-age=31536000, immutable',
        }),
      );
      if (priv) return { url: `${PRIVATE_URL_PREFIX}${key}`, storageKey: key, filename };
      const base = (process.env.R2_PUBLIC_URL as string).replace(/\/+$/, '');
      return { url: `${base}/${key}`, storageKey: key, filename };
    }
    if (backend === 'local') {
      const dir = path.join(localBase(folder), customerId);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, filename), buffer);
      if (priv) return { url: `${PRIVATE_URL_PREFIX}${key}`, storageKey: key, filename };
      return { url: `/uploads/${folder}/${customerId}/${filename}`, storageKey: null, filename };
    }
    throw new BadRequestException(
      'File storage is not configured. Set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, ' +
        'R2_BUCKET and R2_PUBLIC_URL (Cloudflare R2) in the server environment before uploading files.',
    );
  }

  // Reads one stored file (private documents are only ever read through here, never over a public URL).
  async read(storageKey: string): Promise<{ body: Buffer; contentType: string | null }> {
    if (this.backend() === 'r2') {
      if (isPrivateKey(storageKey) && !this.privateConfigured()) throw new BadRequestException('Private document storage is not configured (R2_PRIVATE_BUCKET).');
      const res = await this.getClient().send(new GetObjectCommand({ Bucket: this.bucketFor(storageKey), Key: storageKey }));
      const bytes = await (res.Body as any).transformToByteArray();
      return { body: Buffer.from(bytes), contentType: res.ContentType ?? null };
    }
    const [folder, customerId, ...rest] = storageKey.split('/');
    return { body: fs.readFileSync(path.join(localBase(folder), customerId, rest.join('/'))), contentType: null };
  }

  // One-time move of a document that was stored in the public bucket: copies it to the private bucket, then deletes the public copy.
  async movePublicToPrivate(storageKey: string): Promise<'moved' | 'already_private_or_missing'> {
    if (this.backend() !== 'r2' || !this.privateConfigured()) throw new BadRequestException('R2_PRIVATE_BUCKET is not configured.');
    let obj;
    try {
      obj = await this.getClient().send(new GetObjectCommand({ Bucket: process.env.R2_BUCKET, Key: storageKey }));
    } catch {
      return 'already_private_or_missing';
    }
    const body = Buffer.from(await (obj.Body as any).transformToByteArray());
    await this.getClient().send(
      new PutObjectCommand({
        Bucket: process.env.R2_PRIVATE_BUCKET,
        Key: storageKey,
        Body: body,
        ContentType: obj.ContentType,
        CacheControl: 'private, no-store',
      }),
    );
    await this.getClient().send(new DeleteObjectCommand({ Bucket: process.env.R2_BUCKET, Key: storageKey }));
    return 'moved';
  }

  async remove(
    customerId: string,
    filename: string,
    storageKey: string | null,
    folder = 'page-images',
  ): Promise<void> {
    try {
      if (storageKey && this.r2Configured()) {
        await this.getClient().send(
          new DeleteObjectCommand({ Bucket: this.bucketFor(storageKey), Key: storageKey }),
        );
      } else if (!storageKey || !this.r2Configured()) {
        fs.unlinkSync(path.join(localBase(folder), customerId, filename));
      }
    } catch (err) {
      // Already gone (or a legacy local file wiped by a redeploy) - not fatal.
      this.logger.warn(`Could not delete stored image ${storageKey ?? filename}: ${(err as Error).message}`);
    }
  }
}
