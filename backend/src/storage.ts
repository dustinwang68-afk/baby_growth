import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
export const SUPABASE_BUCKET = process.env.SUPABASE_STORAGE_BUCKET || "media";

let client: ReturnType<typeof createClient> | null = null;

/**
 * Lazily creates the Supabase client. Throws a clear, actionable error if
 * the two required env vars are missing instead of a cryptic fetch failure,
 * since photo upload is the one feature that depends on Supabase Storage
 * rather than the Postgres connection.
 */
export function getSupabase() {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error(
      "未配置 SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY，无法上传照片。请在环境变量里填写 Supabase 项目的 URL 和 service_role key（Project Settings → API）。"
    );
  }
  if (!client) {
    client = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false },
    });
  }
  return client;
}

export interface UploadedImage {
  url: string;
  thumbUrl: string;
  storagePath: string;
}

/**
 * Uploads an original file (photo or video) and its pre-generated
 * thumbnail buffer, if any, to the Supabase Storage bucket, scoped under
 * the family's id, and returns their public URLs. Pass `thumbnail: null`
 * for files with no thumbnail (e.g. videos) — the "thumb" URL then just
 * points at the original file. The bucket must be created as **public**
 * in the Supabase dashboard (see README) so these URLs work without
 * signing.
 */
export async function uploadImagePair(
  familyId: string,
  id: string,
  ext: string,
  original: Buffer,
  originalMime: string,
  thumbnail: Buffer | null
): Promise<UploadedImage> {
  const supabase = getSupabase();
  const basePath = `${familyId}/${id}`;
  const originalPath = `${basePath}/original.${ext}`;
  const thumbPath = `${basePath}/thumb.jpg`;

  const { error: uploadErr } = await supabase.storage
    .from(SUPABASE_BUCKET)
    .upload(originalPath, original, { contentType: originalMime, upsert: false });
  if (uploadErr) throw new Error(`图片上传失败：${uploadErr.message}`);

  let thumbPublicPath = originalPath;
  if (thumbnail) {
    const { error: thumbErr } = await supabase.storage
      .from(SUPABASE_BUCKET)
      .upload(thumbPath, thumbnail, { contentType: "image/jpeg", upsert: false });
    if (!thumbErr) thumbPublicPath = thumbPath;
  }

  const { data: originalUrl } = supabase.storage.from(SUPABASE_BUCKET).getPublicUrl(originalPath);
  const { data: thumbUrl } = supabase.storage.from(SUPABASE_BUCKET).getPublicUrl(thumbPublicPath);

  return {
    url: originalUrl.publicUrl,
    thumbUrl: thumbUrl.publicUrl,
    storagePath: originalPath,
  };
}

/**
 * Best-effort delete of both the original and thumbnail objects for a
 * media row. `storagePath` is the original's path (e.g. "fam123/abc/
 * original.jpg"); the thumbnail always lives alongside it as "thumb.jpg".
 * Failures are swallowed by the caller's own try/catch — losing the DB
 * row's reference matters far more than a dangling storage object.
 */
export async function deleteImagePair(storagePath: string): Promise<void> {
  const supabase = getSupabase();
  const thumbPath = storagePath.replace(/\/[^/]+$/, "/thumb.jpg");
  const paths = thumbPath === storagePath ? [storagePath] : [storagePath, thumbPath];
  await supabase.storage.from(SUPABASE_BUCKET).remove(paths);
}
