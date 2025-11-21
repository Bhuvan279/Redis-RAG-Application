// worker.js
import { Worker } from 'bullmq';
import { redisConnection } from './redis.js';
import { PDFLoader } from '@langchain/community/document_loaders/fs/pdf';
import { CharacterTextSplitter } from '@langchain/textsplitters';
import { OpenAIEmbeddings } from '@langchain/openai';
import { QdrantVectorStore } from '@langchain/qdrant';
import { QdrantClient } from '@qdrant/js-client-rest';
import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3';
import fs from 'fs';
import path from 'path';
import { pipeline } from 'stream/promises';
import dotenv from 'dotenv';

dotenv.config();

const QUEUE = 'file-upload-queue';

// Initialize S3 client
const s3Client = new S3Client({
  region: process.env.AWS_REGION,
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  },
});

// Helper function to download file from S3 to temporary local file
async function downloadFromS3(s3Key, s3Bucket) {
  const tempDir = './temp';
  
  // Ensure temp directory exists
  if (!fs.existsSync(tempDir)) {
    fs.mkdirSync(tempDir, { recursive: true });
  }

  // Generate unique temp filename
  const timestamp = Date.now();
  const tempFilename = `temp_${timestamp}_${path.basename(s3Key)}`;
  const tempPath = path.join(tempDir, tempFilename);

  console.log(`[worker] Downloading from S3: ${s3Key} → ${tempPath}`);

  try {
    const command = new GetObjectCommand({
      Bucket: s3Bucket,
      Key: s3Key,
    });

    const response = await s3Client.send(command);
    
    // Stream the S3 object to local file
    const writeStream = fs.createWriteStream(tempPath);
    await pipeline(response.Body, writeStream);

    console.log(`[worker] Successfully downloaded: ${tempPath}`);
    return tempPath;
  } catch (error) {
    console.error(`[worker] Error downloading from S3:`, error);
    throw new Error(`Failed to download file from S3: ${error.message}`);
  }
}

const worker = new Worker(
  QUEUE,
  async (job) => {
    const data = typeof job.data === 'string' ? JSON.parse(job.data) : job.data;
    console.log('[worker] Processing job:', {
      userId: data.userId,
      isGuest: data.isGuest,
      s3Key: data.s3Key,
      collectionName: data.collectionName
    });

    let tempFilePath = null;

    try {
      if (!data?.s3Key) throw new Error('Job is missing "s3Key"');
      if (!data?.s3Bucket) throw new Error('Job is missing "s3Bucket"');
      if (!data?.userId) throw new Error('Job is missing "userId"');
      if (!data?.collectionName) throw new Error('Job is missing "collectionName"');

      // 1) Download from S3 to temporary file
      tempFilePath = await downloadFromS3(data.s3Key, data.s3Bucket);

      // 2) Load + split PDF
      console.log('[worker] Loading PDF…');
      const docs = await new PDFLoader(tempFilePath).load();
      console.log('[worker] PDF loaded: docs=', docs.length);

      const splitter = new CharacterTextSplitter({ chunkSize: 800, chunkOverlap: 120 });
      const chunks = await splitter.splitDocuments(docs);
      console.log('[worker] Split into chunks:', chunks.length);

      // 3) Add user-specific metadata
      chunks.forEach((d, i) => {
        d.metadata = {
          ...d.metadata,
          user_id: data.userId,
          is_guest: data.isGuest || false,
          file_name: data.filename,
          s3_key: data.s3Key,
          chunk_id: `${data.filename}-${i}`,
          upload_timestamp: new Date().toISOString(),
        };
      });

      // 4) Embeddings
      console.log('[worker] Preparing embeddings…');
      const embeddings = new OpenAIEmbeddings({
        model: 'text-embedding-3-small',
        apiKey: process.env.OPENAI_API_KEY,
      });

      // 5) Qdrant client
      console.log('[worker] Connecting to Qdrant…', process.env.QDRANT_URL);
      const client = new QdrantClient({
        url: process.env.QDRANT_URL,       
        apiKey: process.env.QDRANT_API_KEY 
      });

      // 6) Create user-specific collection and insert
      console.log(`[worker] Upserting into user-specific collection: ${data.collectionName}`);
      
      try {
        // Try to get existing collection first
        await client.getCollection(data.collectionName);
        console.log(`[worker] Collection ${data.collectionName} already exists, adding documents`);
        
        // Add to existing collection
        const vectorStore = await QdrantVectorStore.fromExistingCollection(embeddings, {
          client,
          collectionName: data.collectionName,
        });
        
        await vectorStore.addDocuments(chunks);
      } catch (collectionError) {
        // Collection doesn't exist, create new one
        console.log(`[worker] Creating new collection: ${data.collectionName}`);
        await QdrantVectorStore.fromDocuments(chunks, embeddings, {
          client,
          collectionName: data.collectionName,
        });
      }

      console.log(`[worker] Successfully processed ${chunks.length} chunks for user ${data.userId}`);
      console.log(`[worker] Collection: ${data.collectionName}`);
      console.log(`[worker] S3 Key: ${data.s3Key}`);
      console.log(`[worker] Guest mode: ${data.isGuest}`);

    } catch (err) {
      console.error('[worker] ERROR:', err);
      throw err;
    } finally {
      // Always clean up temporary file
      if (tempFilePath && fs.existsSync(tempFilePath)) {
        try {
          fs.unlinkSync(tempFilePath);
          console.log(`[worker] Cleaned up temporary file: ${tempFilePath}`);
        } catch (cleanupError) {
          console.warn(`[worker] Could not clean up temporary file: ${cleanupError.message}`);
        }
      }
    }
  },
  {
    concurrency: 2,
    connection: redisConnection
  }
);

// BullMQ event logs
worker.on('completed', (job) => {
  console.log(`[worker] Job COMPLETED: ${job.id}`);
});

worker.on('failed', (job, err) => {
  console.error(`[worker] Job FAILED: ${job?.id}`, err);
});