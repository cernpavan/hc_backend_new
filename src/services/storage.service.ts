import { v4 as uuidv4 } from 'uuid';
import path from 'path';
import sharp from 'sharp';

// Check if S3/R2 is configured
const isS3Configured = (): boolean => {
  return !!(
    process.env.R2_ACCOUNT_ID &&
    process.env.R2_ACCESS_KEY_ID &&
    process.env.R2_SECRET_ACCESS_KEY &&
    process.env.R2_BUCKET_NAME &&
    process.env.R2_PUBLIC_URL
  );
};

// Lazy load S3 client (only when needed)
let s3Client: any = null;
let S3Client: any = null;
let PutObjectCommand: any = null;

const getS3Client = async (): Promise<any> => {
  if (!isS3Configured()) {
    throw new Error('S3/R2 storage is not configured. Please set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME, and R2_PUBLIC_URL environment variables.');
  }

  // Dynamically import S3 SDK only when needed
  if (!S3Client || !PutObjectCommand) {
    try {
      const s3Module = await import('@aws-sdk/client-s3');
      S3Client = s3Module.S3Client;
      PutObjectCommand = s3Module.PutObjectCommand;
    } catch (error) {
      throw new Error('AWS S3 SDK is not installed. Run: npm install @aws-sdk/client-s3');
    }
  }

  if (!s3Client) {
    s3Client = new S3Client({
      region: 'auto',
      endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: process.env.R2_ACCESS_KEY_ID || '',
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY || '',
      },
    });
  }
  return s3Client;
};

// Image processing options
const IMAGE_OPTIONS = {
  maxWidth: 1920,
  maxHeight: 1080,
  quality: 80,
};

// Process and optimize image
const processImage = async (buffer: Buffer, mimetype: string): Promise<Buffer> => {
  let processor = sharp(buffer);

  // Resize if too large
  processor = processor.resize(IMAGE_OPTIONS.maxWidth, IMAGE_OPTIONS.maxHeight, {
    fit: 'inside',
    withoutEnlargement: true,
  });

  // Convert based on mime type
  if (mimetype === 'image/jpeg' || mimetype === 'image/jpg') {
    return processor.jpeg({ quality: IMAGE_OPTIONS.quality }).toBuffer();
  } else if (mimetype === 'image/png') {
    return processor.png({ quality: IMAGE_OPTIONS.quality }).toBuffer();
  } else if (mimetype === 'image/webp') {
    return processor.webp({ quality: IMAGE_OPTIONS.quality }).toBuffer();
  } else if (mimetype === 'image/gif') {
    // Don't process GIFs (might break animations)
    return buffer;
  }

  return processor.jpeg({ quality: IMAGE_OPTIONS.quality }).toBuffer();
};

// Upload file to storage
export const uploadToStorage = async (file: Express.Multer.File): Promise<string> => {
  if (!isS3Configured()) {
    throw new Error('Image upload is not available. S3/R2 storage is not configured. For local testing, image uploads are disabled.');
  }

  const ext = path.extname(file.originalname);
  const fileName = `${uuidv4()}${ext}`;
  const key = `images/${fileName}`;

  // Process image
  const processedBuffer = await processImage(file.buffer, file.mimetype);

  // Upload to R2
  const client = await getS3Client();
  await client.send(
    new PutObjectCommand({
      Bucket: process.env.R2_BUCKET_NAME,
      Key: key,
      Body: processedBuffer,
      ContentType: file.mimetype,
    })
  );

  // Return public URL
  return `${process.env.R2_PUBLIC_URL}/${key}`;
};

// Delete file from storage
export const deleteFromStorage = async (url: string): Promise<void> => {
  // Extract key from URL
  const key = url.replace(`${process.env.R2_PUBLIC_URL}/`, '');

  // TODO: Implement delete
  console.log('Delete file:', key);
};
