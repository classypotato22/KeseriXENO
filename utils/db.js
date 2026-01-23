/**
 * MongoDB Database Connection Manager (MongoDB-ONLY)
 * 
 * MongoDB is REQUIRED. No fallbacks to JSON or in-memory stores.
 */

const mongoose = require('mongoose');

let isConnected = false;

/**
 * Connect to MongoDB
 * @param {string} mongoUri - MongoDB connection string
 * @returns {Promise<boolean>} Connection success status
 */
async function connect(mongoUri) {
  if (isConnected) {
    console.log('✅ MongoDB already connected');
    return true;
  }

  if (!mongoUri) {
    console.error('❌ FATAL: MongoDB URI not provided');
    throw new Error('MongoDB URI is REQUIRED');
  }

  try {
    await mongoose.connect(mongoUri, {
      serverSelectionTimeoutMS: 10000,
      socketTimeoutMS: 45000,
      bufferCommands: false // Fail fast
    });

    isConnected = true;
    console.log('✅ MongoDB connected successfully');

    mongoose.connection.on('disconnected', () => {
      console.warn('⚠️ MongoDB disconnected');
      isConnected = false;
    });

    mongoose.connection.on('error', (err) => {
      console.error('❌ MongoDB connection error:', err);
    });

    return true;
  } catch (error) {
    console.error('❌ FATAL: Failed to connect to MongoDB:', error.message);
    isConnected = false;
    throw error;
  }
}

/**
 * Check if database is connected
 * @returns {boolean} Connection status
 */
function isDbConnected() {
  return isConnected && mongoose.connection.readyState === 1;
}

/**
 * Disconnect from MongoDB
 * @returns {Promise<void>}
 */
async function disconnect() {
  if (!isConnected) return;

  try {
    await mongoose.disconnect();
    isConnected = false;
    console.log('✅ MongoDB disconnected');
  } catch (error) {
    console.error('❌ Error disconnecting from MongoDB:', error);
  }
}

module.exports = {
  connect,
  isDbConnected,
  disconnect,
  mongoose
};
