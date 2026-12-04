import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  HeadBucketCommand,
  CreateBucketCommand,
} from '@aws-sdk/client-s3';
import { db } from '../db/index.ts';
import { storageObjects } from '../db/schema.ts';
import { and, eq } from 'drizzle-orm';

const RUSTFS_ROOT = path.resolve(
  process.cwd(),
  process.env.RUSTFS_DATA_DIR || '.edgeai-data/rustfs'
);

const DEFAULT_LOGICAL_BUCKETS = [
  'ota-releases',
  'multimedia-streams',
  'device-snapshots',
  'diagnostics-bundles',
];

export class RustFSStorage {
  private s3Client: S3Client | null = null;
  private primaryBucket: string;
  private bucketEnsured = false;

  constructor() {
    this.primaryBucket = (process.env.RUSTFS_BUCKET || 'edgeaiplatform').trim();

    const endpoint = process.env.RUSTFS_ENDPOINT?.trim();
    const accessKeyId = process.env.RUSTFS_ACCESS_KEY?.trim();
    const secretAccessKey = process.env.RUSTFS_SECRET_KEY?.trim();

    if (endpoint && accessKeyId && secretAccessKey) {
      this.s3Client = new S3Client({
        endpoint,
        region: process.env.RUSTFS_REGION?.trim() || 'us-east-1',
        credentials: { accessKeyId, secretAccessKey },
        forcePathStyle: process.env.RUSTFS_FORCE_PATH_STYLE !== 'false',
      });
      console.log(
        `[RustFS] Configured remote S3 endpoint (${endpoint}) targeting bucket "${this.primaryBucket}"`
      );
    } else {
      fs.mkdirSync(RUSTFS_ROOT, { recursive: true });
      for (const bucket of DEFAULT_LOGICAL_BUCKETS) {
        fs.mkdirSync(path.join(RUSTFS_ROOT, this.primaryBucket, bucket), { recursive: true });
      }
      console.log(
        `[RustFS] Using local disk fallback (${RUSTFS_ROOT}/${this.primaryBucket})`
      );
    }
  }

  isRemote(): boolean {
    return this.s3Client !== null;
  }

  getPrimaryBucket(): string {
    return this.primaryBucket;
  }

  private async ensureRemoteBucket(): Promise<void> {
    if (!this.s3Client || this.bucketEnsured) return;
    try {
      await this.s3Client.send(new HeadBucketCommand({ Bucket: this.primaryBucket }));
      this.bucketEnsured = true;
    } catch {
      try {
        await this.s3Client.send(new CreateBucketCommand({ Bucket: this.primaryBucket }));
        this.bucketEnsured = true;
      } catch (err) {
        console.warn('[RustFS] Bucket check/create warning:', (err as Error).message);
      }
    }
  }

  private buildS3Key(logicalBucket: string, objectKey: string): string {
    const cleanBucket = logicalBucket.replace(/[^a-zA-Z0-9_-]/g, '_');
    const cleanKey = objectKey.replace(/\.\./g, '').replace(/^\/+/, '');
    return `${cleanBucket}/${cleanKey}`;
  }

  private resolveSafeLocalPath(logicalBucket: string, key: string): string {
    const safeBucket = logicalBucket.replace(/[^a-zA-Z0-9_-]/g, '_');
    const safeKey = key.replace(/\.\./g, '').replace(/^\/+/, '');
    const baseDir = path.resolve(RUSTFS_ROOT, this.primaryBucket, safeBucket);
    fs.mkdirSync(baseDir, { recursive: true });
    const targetPath = path.resolve(baseDir, safeKey);
    if (!targetPath.startsWith(baseDir + path.sep)) {
      throw new Error('Invalid object key path');
    }
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    return targetPath;
  }

  async putObject(params: {
    orgId: number;
    bucket: string;
    objectKey: string;
    filename: string;
    contentType: string;
    buffer: Buffer;
    uploadedBy: string;
  }) {
    const etagSha256 = crypto.createHash('sha256').update(params.buffer).digest('hex');

    if (this.s3Client) {
      await this.ensureRemoteBucket();
      const s3Key = this.buildS3Key(params.bucket, params.objectKey);
      await this.s3Client.send(
        new PutObjectCommand({
          Bucket: this.primaryBucket,
          Key: s3Key,
          Body: params.buffer,
          ContentType: params.contentType,
          Metadata: {
            orgid: String(params.orgId),
            etagsha256: etagSha256,
          },
        })
      );
    } else {
      const filePath = this.resolveSafeLocalPath(params.bucket, params.objectKey);
      fs.writeFileSync(filePath, params.buffer);
    }

    const existing = await db
      .select()
      .from(storageObjects)
      .where(
        and(
          eq(storageObjects.orgId, params.orgId),
          eq(storageObjects.bucket, params.bucket),
          eq(storageObjects.objectKey, params.objectKey)
        )
      );

    if (existing.length > 0) {
      const [updated] = await db
        .update(storageObjects)
        .set({
          filename: params.filename,
          contentType: params.contentType,
          sizeBytes: params.buffer.length,
          etagSha256,
          uploadedBy: params.uploadedBy,
        })
        .where(eq(storageObjects.id, existing[0].id))
        .returning();
      return updated;
    }

    const [inserted] = await db
      .insert(storageObjects)
      .values({
        orgId: params.orgId,
        bucket: params.bucket,
        objectKey: params.objectKey,
        filename: params.filename,
        contentType: params.contentType,
        sizeBytes: params.buffer.length,
        etagSha256,
        uploadedBy: params.uploadedBy,
      })
      .returning();

    return inserted;
  }

  async getObjectBuffer(logicalBucket: string, objectKey: string): Promise<Buffer | null> {
    if (this.s3Client) {
      try {
        const s3Key = this.buildS3Key(logicalBucket, objectKey);
        const resp = await this.s3Client.send(
          new GetObjectCommand({
            Bucket: this.primaryBucket,
            Key: s3Key,
          })
        );
        if (!resp.Body) return null;
        const bytes = await resp.Body.transformToByteArray();
        return Buffer.from(bytes);
      } catch {
        return null;
      }
    }

    try {
      const filePath = this.resolveSafeLocalPath(logicalBucket, objectKey);
      if (!fs.existsSync(filePath)) return null;
      return fs.readFileSync(filePath);
    } catch {
      return null;
    }
  }

  async deleteObject(orgId: number, logicalBucket: string, objectKey: string): Promise<boolean> {
    try {
      if (this.s3Client) {
        const s3Key = this.buildS3Key(logicalBucket, objectKey);
        await this.s3Client.send(
          new DeleteObjectCommand({
            Bucket: this.primaryBucket,
            Key: s3Key,
          })
        );
      } else {
        const filePath = this.resolveSafeLocalPath(logicalBucket, objectKey);
        if (fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
        }
      }

      await db
        .delete(storageObjects)
        .where(
          and(
            eq(storageObjects.orgId, orgId),
            eq(storageObjects.bucket, logicalBucket),
            eq(storageObjects.objectKey, objectKey)
          )
        );
      return true;
    } catch {
      return false;
    }
  }

  getBuckets(): string[] {
    return DEFAULT_LOGICAL_BUCKETS;
  }
}

export const rustfs = new RustFSStorage();
