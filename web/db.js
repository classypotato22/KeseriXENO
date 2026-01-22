/**
 * MongoDB Database Connection Manager
 * 
 * Handles connection pooling, reconnection logic, and graceful shutdown.
 * Uses mongoose for MongoDB Atlas connection.
 */

const mongoose = require('mongoose');

// Connection state
let isConnected = false;
let connectionPromise = null;

/**
 * Connect to MongoDB Atlas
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
        console.error('❌ MONGODB_URI environment variable not set');
        throw new Error('MongoDB connection string not configured');
    }

    // Connection options optimized for production
    const options = {
        maxPoolSize: 10,
        minPoolSize: 2,
        serverSelectionTimeoutMS: 5000,
        socketTimeoutMS: 45000,
        bufferCommands: false,
        autoIndex: process.env.NODE_ENV !== 'production'
    };

    console.log('🔌 Connecting to MongoDB Atlas...');

    connectionPromise = mongoose.connect(uri, options)
        .then((mongoose) => {
            isConnected = true;
            connectionPromise = null;
            console.log('✅ MongoDB connected successfully');
            return mongoose.connection;
        })
        .catch((error) => {
            connectionPromise = null;
            console.error('❌ MongoDB connection error:', error.message);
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
