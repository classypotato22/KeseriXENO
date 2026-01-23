/**
 * MongoDB Database Connection Manager
 * Handles connection to MongoDB and provides connection state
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
    console.error('❌ MongoDB URI not provided');
    return false;
  }

  try {
    await mongoose.connect(mongoUri, {
      serverSelectionTimeoutMS: 5000,
      socketTimeoutMS: 45000,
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
    console.error('❌ Failed to connect to MongoDB:', error.message);
    isConnected = false;
    return false;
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
