import multer from 'multer';
import path from 'path';
import { Request } from 'express';
import { toFile } from '@imagekit/nodejs';
import imagekit from '../config/imagekit';
import { ApiError } from '../utils/ApiError';

export const MAX_UPLOAD_SIZE_BYTES = 25 * 1024 * 1024; // 25MB (matches ImageKit transformation limit)

const MIME_EXTENSIONS: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'video/quicktime': '.mov',
};

/**
 * Multer configuration with memory storage.
 * Files are stored in memory buffer before uploading to ImageKit.
 */
const storage = multer.memoryStorage();

const fileFilter = (
  _req: Request,
  file: Express.Multer.File,
  cb: multer.FileFilterCallback
) => {
  // Allowed image types
  const imageTypes = ['image/jpeg', 'image/png', 'image/webp'];
  // Allowed video types
  const videoTypes = ['video/mp4', 'video/webm', 'video/quicktime'];

  if ([...imageTypes, ...videoTypes].includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new ApiError(400, 'Only image (JPEG, PNG, WebP) and video (MP4, WebM, MOV) files are allowed'));
  }
};

export const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: MAX_UPLOAD_SIZE_BYTES,
  },
});

function buildSafeFileName(
  originalName: string | undefined,
  mimeType: string | undefined,
  resourceType: 'image' | 'video'
): string {
  const fallbackExt = (mimeType && MIME_EXTENSIONS[mimeType]) || (resourceType === 'video' ? '.mp4' : '.jpg');
  if (!originalName) {
    return `upload${fallbackExt}`;
  }
  const parsed = path.parse(originalName);
  const baseName = parsed.name.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 60) || 'upload';
  const ext = parsed.ext.toLowerCase().replace(/[^a-z0-9.]/g, '') || fallbackExt;
  return `${baseName}${ext}`;
}

/**
 * Upload a file buffer to ImageKit.
 * @param fileBuffer The file buffer from multer
 * @param folder The ImageKit folder
 * @param resourceType 'image' or 'video'
 * @param originalName Optional original filename to preserve extension
 * @param mimeType Optional MIME type for fallback extension & multipart metadata
 * @returns ImageKit upload result with url
 */
export async function uploadToImageKit(
  fileBuffer: Buffer,
  folder: string,
  resourceType: 'image' | 'video' = 'image',
  originalName?: string,
  mimeType?: string
): Promise<{ url: string; publicId: string }> {
  try {
    const fileName = buildSafeFileName(originalName, mimeType, resourceType);
    const file = await toFile(fileBuffer, fileName, mimeType ? { type: mimeType } : undefined);

    const result = await imagekit.files.upload({
      file,
      fileName,
      folder: `/sewashayog/${folder}`,
    });

    return {
      url: result.url || '',
      publicId: result.fileId || '',
    };
  } catch (error: any) {
    throw new ApiError(500, `ImageKit upload failed: ${error.message}`);
  }
}
