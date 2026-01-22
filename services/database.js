/**
 * Database Singleton
 * 
 * Single MongoDB connection shared by bot and web panel.
 * This is the ONLY place MongoDB connection is established.
 */

const mongoose = require('mongoose');

// Connection state
let isConnected = false;
let connectionPromise = null;

/**
 * Get MongoDB connection (singleton pattern)
 * @returns {Promise<mongoose.Connection>}
 */
async function connect() {
    // Already connected
    if (isConnected && mongoose.connection.readyState === 1) {
        return mongoose.connection;
    }

    // Connection in progress
    if (connectionPromise) {
        return connectionPromise;
    }

    const mongoUri = process.env.MONGODB_URI;
    if (!mongoUri) {
        throw new Error('MONGODB_URI not set in environment');
    }

    connectionPromise = mongoose.connect(mongoUri, {
        maxPoolSize: 10,
        serverSelectionTimeoutMS: 5000,
        socketTimeoutMS: 45000
    }).then(() => {
        isConnected = true;
        console.log('📡 MongoDB connected (singleton)');
        return mongoose.connection;
    }).catch((error) => {
        connectionPromise = null;
        throw error;
    });

    // Handle connection events
    mongoose.connection.on('disconnected', () => {
        isConnected = false;
        console.log('🔌 MongoDB disconnected');
    });

    mongoose.connection.on('reconnected', () => {
        isConnected = true;
        console.log('🔄 MongoDB reconnected');
    });

    mongoose.connection.on('error', (err) => {
        console.error('❌ MongoDB error:', err.message);
    });

    return connectionPromise;
}

/**
 * Check if connected
 */
function isReady() {
    return isConnected && mongoose.connection.readyState === 1;
}

/**
 * Get connection status
 */
function getStatus() {
    return {
        connected: isConnected,
        readyState: mongoose.connection.readyState,
        host: mongoose.connection.host,
        name: mongoose.connection.name
    };
}

/**
 * Graceful disconnect
 */
async function disconnect() {
    if (mongoose.connection.readyState !== 0) {
        await mongoose.connection.close();
        isConnected = false;
        connectionPromise = null;
        console.log('👋 MongoDB connection closed');
    }
}

module.exports = {
    connect,
    disconnect,
    isReady,
    getStatus,
    mongoose
};
