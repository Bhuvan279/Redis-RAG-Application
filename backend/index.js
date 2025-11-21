import express from 'express';
import cors from 'cors';
import multer from 'multer';
import { Queue } from 'bullmq';
import { redisConnection } from './redis.js';
import { OpenAIEmbeddings } from '@langchain/openai';
import { QdrantVectorStore } from '@langchain/qdrant';
import { QdrantClient } from '@qdrant/js-client-rest';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import dotenv from 'dotenv';
import OpenAI from 'openai';

dotenv.config();

const BULL_PREFIX = '{bullmq}';

const client = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

const qdrantClient = new QdrantClient({
  url: process.env.QDRANT_URL,
  apiKey: process.env.QDRANT_API_KEY
});

// Initialize S3 client
const s3Client = new S3Client({
  region: process.env.AWS_REGION,
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  },
});

const queue = new Queue('file-upload-queue', { connection: redisConnection, prefix: BULL_PREFIX });

// Helper function to generate collection name
const getCollectionName = (userId, isGuest = false) => {
  const cleanId = userId.replace(/[^a-zA-Z0-9]/g, '_');
  
  if (isGuest) {
    return `guest_${cleanId}`;
  }
  return `user_${cleanId}`;
};

// Helper function to generate S3 key with user isolation
const generateS3Key = (userId, filename, isGuest = false) => {
  const timestamp = Date.now();
  const folder = isGuest ? 'guests' : 'users';
  const cleanFilename = filename.replace(/[^a-zA-Z0-9.-]/g, '_');
  return `${folder}/${userId}/${timestamp}-${cleanFilename}`;
};

// Configure multer to use memory storage (files will be uploaded to S3)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 25 * 1024 * 1024, // 10MB limit
  },
  fileFilter: (req, file, cb) => {
    if (file.mimetype === 'application/pdf') {
      cb(null, true);
    } else {
      cb(new Error('Only PDF files are allowed'), false);
    }
  },
});

const corsOptions = {
  origin(origin, cb) {
    // allow same-origin/non-browser (curl, health checks)
    if (!origin) return cb(null, true);
    const allowedOrigins = [
      "https://quillai.xyz",
      "https://quillai-frontend-env.eba-piqin4pr.us-east-2.elasticbeanstalk.com",
      "http://quillai-frontend-env.eba-piqin4pr.us-east-2.elasticbeanstalk.com",
      "http://localhost:3000",
    ];
    cb(null, allowedOrigins.includes(origin));
  },
  credentials: true, // if you use cookies (Clerk)
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With"],
  maxAge: 86400,
};

const app = express();
app.use(cors(corsOptions));           // ✅ only once
app.options("*", cors(corsOptions));  // ✅ same options for preflight
app.use(express.json());


app.get('/', (req, res) => {
  return res.json({ status: 'All Good!' });
});

app.post('/upload/pdf', upload.single('pdf'), async (req, res) => {
  try {
    const { userId, isGuest } = req.body;
    
    if (!userId) {
      return res.status(400).json({ error: 'userId is required' });
    }

    if (!req.file) {
      return res.status(400).json({ error: 'No PDF file provided' });
    }

    const collectionName = getCollectionName(userId, isGuest === 'true');
    const s3Key = generateS3Key(userId, req.file.originalname, isGuest === 'true');

    console.log(`[server] Uploading file for user: ${userId}, isGuest: ${isGuest}`);
    console.log(`[server] S3 Key: ${s3Key}`);
    console.log(`[server] Collection: ${collectionName}`);

    // Upload file to S3
    const uploadCommand = new PutObjectCommand({
      Bucket: process.env.S3_BUCKET_NAME,
      Key: s3Key,
      Body: req.file.buffer,
      ContentType: 'application/pdf',
      Metadata: {
        userId: userId,
        isGuest: isGuest || 'false',
        originalName: req.file.originalname,
        uploadTimestamp: new Date().toISOString(),
      },
    });

    await s3Client.send(uploadCommand);
    console.log(`[server] File uploaded to S3: ${s3Key}`);

    // Add job to queue with S3 information
    await queue.add(
      'file-ready',
      JSON.stringify({
        filename: req.file.originalname,
        s3Key: s3Key,
        s3Bucket: process.env.S3_BUCKET_NAME,
        userId: userId,
        isGuest: isGuest === 'true',
        collectionName: collectionName,
        fileSize: req.file.size,
      })
    );

    return res.json({ 
      message: 'File uploaded successfully',
      s3Key: s3Key,
      collectionName: collectionName,
      fileSize: req.file.size 
    });
  } catch (error) {
    console.error('Upload error:', error);
    return res.status(500).json({ 
      error: 'Upload failed', 
      details: error.message 
    });
  }
});

app.get('/chat', async (req, res) => {
  try {
    const userQuery = req.query.message;
    const userId = req.query.userId;
    const isGuest = req.query.isGuest === 'true';
    
    if (!userId) {
      return res.status(400).json({ error: 'userId is required for chat' });
    }

    const collectionName = getCollectionName(userId, isGuest);
    
    // Check if collection exists
    try {
      await qdrantClient.getCollection(collectionName);
    } catch (error) {
      return res.json({
        message: 'Please upload a PDF first to start chatting.',
        docs: [],
      });
    }

    const embeddings = new OpenAIEmbeddings({
      model: 'text-embedding-3-small',
      apiKey: process.env.OPENAI_API_KEY,
    });

    const vectorStore = await QdrantVectorStore.fromExistingCollection(
      embeddings,
      {
        url: process.env.QDRANT_URL,
        collectionName: collectionName,
      }
    );

    const ret = vectorStore.asRetriever({
      k: 2,
    });

    const result = await ret.invoke(userQuery);

    const SYSTEM_PROMPT = `
You are a helpful AI Assistant who answers the user query based on the available context from PDF File.
Context:
${JSON.stringify(result)}
`;

    const chatResult = await client.chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: userQuery },
      ],
    });

    return res.json({
      message: chatResult.choices[0].message.content,
      docs: result,
      collectionName: collectionName,
    });
  } catch (error) {
    console.error('Chat error:', error);
    return res.status(500).json({ 
      error: 'Chat failed',
      message: 'Sorry, something went wrong. Please try again.' 
    });
  }
});

app.get('/redis-health', async (_req, res) => {
  try {
    await redisConnection.set('ping','pong','EX',30);
    const v = await redisConnection.get('ping');
    res.json({ ok: v === 'pong', value: v });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
});

const PORT = process.env.PORT || 8000;          
const HOST = '0.0.0.0';                         
app.listen(PORT, HOST, () => console.log(`[server] listening on ${HOST}:${PORT}`));