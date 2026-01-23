/**
 * MongoDB Database Connection Manager (MongoDB-ONLY)
 * 
 * Handles connection pooling, reconnection logic, and graceful shutdown.
 * MongoDB is REQUIRED - no fallbacks.
 */

const mongoose = require('mongoose');

// Connection state
let isConnected = false;
let connectionPromise = null;

/**
 * Connect to MongoDB Atlas
 * MongoDB is REQUIRED - throws if connection fails
 * @returns {Promise<mongoose.Connection>}
 */
async function connect() {
    // Return existing connection if already connected
    if (isConnected && mongoose.connection.readyState === 1) {
        return mongoose.connection;
    }

    // Return pending connection promise if connecting
    if (connectionPromise) {
        return connectionPromise;
    }

    const uri = process.env.MONGODB_URI;

    if (!uri) {
        console.error('❌ FATAL: MONGODB_URI environment variable not set');
        throw new Error('MongoDB connection string not configured. MongoDB is REQUIRED.');
    }

    // Connection options optimized for production
    const options = {
        maxPoolSize: 10,
        minPoolSize: 2,
        serverSelectionTimeoutMS: 10000,
        socketTimeoutMS: 45000,
        bufferCommands: false // Fail fast if not connected
    };

    console.log('🔌 Connecting to MongoDB (REQUIRED)...');

    connectionPromise = mongoose.connect(uri, options)
        .then((mongoose) => {
            isConnected = true;
            connectionPromise = null;
            console.log('✅ MongoDB connected successfully');
            return mongoose.connection;
        })
        .catch((error) => {
            connectionPromise = null;
            console.error('❌ FATAL: MongoDB connection failed:', error.message);
            throw error;
        });

    return connectionPromise;
}

/**
 * Disconnect from MongoDB
 */
async function disconnect() {
    if (!isConnected) return;

    try {
        await mongoose.disconnect();
        isConnected = false;
        console.log('🔌 MongoDB disconnected');
    } catch (error) {
        console.error('❌ MongoDB disconnect error:', error.message);
    }
}

/**
 * Get connection status
 * @returns {boolean}
 */
function getStatus() {
    return {
        connected: isConnected,
        readyState: mongoose.connection.readyState,
        host: mongoose.connection.host || null
    };
}

// Connection event handlers
mongoose.connection.on('connected', () => {
    console.log('📡 MongoDB connection established');
});

mongoose.connection.on('disconnected', () => {
    isConnected = false;
    console.log('📡 MongoDB connection lost');
});

mongoose.connection.on('error', (err) => {
    console.error('📡 MongoDB connection error:', err.message);
});

// Graceful shutdown
process.on('SIGINT', async () => {
    await disconnect();
    process.exit(0);
});

module.exports = {
    connect,
    disconnect,
    getStatus,
    mongoose
};
