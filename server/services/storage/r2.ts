import {
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import type { StorageDriver } from './driver'

// A private Cloudflare R2 bucket over its S3 API. Nothing in the bucket is
// public: reads go through presigned links that expire.
export interface R2Config {
  endpoint: string
  accessKeyId: string
  secretAccessKey: string
  bucket: string
}

export function createR2Driver(config: R2Config, client?: S3Client): StorageDriver {
  const s3 =
    client ??
    new S3Client({
      region: 'auto', // R2 has no regions
      endpoint: config.endpoint,
      forcePathStyle: true, // <endpoint>/<bucket>/<key>
      credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
    })
  const Bucket = config.bucket

  return {
    async put(key, body, contentType) {
      await s3.send(
        new PutObjectCommand({ Bucket, Key: key, Body: body, ContentType: contentType }),
      )
    },
    async get(key) {
      const res = await s3.send(new GetObjectCommand({ Bucket, Key: key }))
      if (!res.Body) throw new Error(`Empty storage object: ${key}`)
      return Buffer.from(await res.Body.transformToByteArray())
    },
    async delete(key) {
      // S3 deletes are idempotent: deleting a missing key succeeds.
      await s3.send(new DeleteObjectCommand({ Bucket, Key: key }))
    },
    async deletePrefix(prefix) {
      if (!prefix.endsWith('/')) throw new Error(`Invalid storage prefix: ${prefix}`)
      let ContinuationToken: string | undefined
      do {
        const page = await s3.send(
          new ListObjectsV2Command({ Bucket, Prefix: prefix, ContinuationToken }),
        )
        const Objects = (page.Contents ?? []).flatMap((o) => (o.Key ? [{ Key: o.Key }] : []))
        if (Objects.length > 0) {
          await s3.send(new DeleteObjectsCommand({ Bucket, Delete: { Objects, Quiet: true } }))
        }
        ContinuationToken = page.IsTruncated ? page.NextContinuationToken : undefined
      } while (ContinuationToken)
    },
    signedUrl(key, ttlSeconds) {
      return getSignedUrl(s3, new GetObjectCommand({ Bucket, Key: key }), {
        expiresIn: ttlSeconds,
      })
    },
  }
}
