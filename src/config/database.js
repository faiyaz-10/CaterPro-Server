import { MongoClient } from 'mongodb';

const uri = process.env.MONGODB_URI;
if (!uri) {
  throw new Error('MONGODB_URI is required. Add it to server/.env or your Vercel project environment variables.');
}

const clientOptions = {
  maxPoolSize: 10,
  serverSelectionTimeoutMS: 10_000,
};

const globalStore = globalThis;

if (!globalStore.__caterproMongoClient) {
  globalStore.__caterproMongoClient = new MongoClient(uri, clientOptions);
}

export const mongoClient = globalStore.__caterproMongoClient;
export const db = mongoClient.db(process.env.MONGODB_DB_NAME || undefined);

export async function connectDatabase() {
  if (!globalStore.__caterproMongoConnectPromise) {
    globalStore.__caterproMongoConnectPromise = mongoClient.connect().catch((error) => {
      globalStore.__caterproMongoConnectPromise = undefined;
      throw error;
    });
  }
  await globalStore.__caterproMongoConnectPromise;
  return db;
}

export async function ensureIndexes() {
  if (!globalStore.__caterproIndexesPromise) {
    globalStore.__caterproIndexesPromise = (async () => {
      await connectDatabase();
      await Promise.all([
        db.collection('packages').createIndex({ status: 1, categoryId: 1, pricePerPerson: 1 }),
        db.collection('packages').createIndex({ name: 'text', description: 'text' }),
        db.collection('bookings').createIndex({ customerId: 1, createdAt: -1 }),
        db.collection('bookings').createIndex({ managerId: 1, status: 1, eventDate: 1 }),
        db.collection('transactions').createIndex({ bookingId: 1 }, { unique: true }),
        db.collection('transactions').createIndex({ transactionId: 1 }, { unique: true, sparse: true }),
        db.collection('transactions').createIndex({ valId: 1 }, { unique: true, sparse: true }),
        db.collection('categories').createIndex({ slug: 1 }, { unique: true }),
        db.collection('reviews').createIndex({ bookingId: 1 }, { unique: true }),
        db.collection('notifications').createIndex({ userId: 1, createdAt: -1 }),
        db.collection('bookingReports').createIndex({ status: 1, createdAt: -1 }),
        db.collection('bookingReports').createIndex({ bookingId: 1, createdAt: -1 }),
      ]);
    })().catch((error) => {
      globalStore.__caterproIndexesPromise = undefined;
      throw error;
    });
  }
  await globalStore.__caterproIndexesPromise;
}
