/**
 * Discord OAuth2 Authentication Module
 * 
 * Handles Discord OAuth2 flow:
 * - Authorization URL generation
 * - Token exchange
 * - Token refresh
 * - User info fetch
 */

const axios = require('axios');

const DISCORD_API = 'https://discord.com/api/v10';
const DISCORD_OAUTH_URL = 'https://discord.com/api/oauth2';

/**
 * Generate Discord OAuth2 authorization URL
 * @param {string} state - CSRF state token
 * @returns {string} Authorization URL
 */
function getAuthorizationUrl(state) {
    const clientId = process.env.DISCORD_CLIENT_ID;
    const redirectUri = process.env.DISCORD_REDIRECT_URI;

    if (!clientId || !redirectUri) {
        throw new Error('Discord OAuth2 not configured');
    }

    const params = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: 'identify guilds',
        state: state,
        prompt: 'consent'
    });

    return `${DISCORD_OAUTH_URL}/authorize?${params.toString()}`;
}

/**
 * Exchange authorization code for tokens
 * @param {string} code - Authorization code from callback
 * @returns {Promise<Object>} Token response
 */
async function exchangeCode(code) {
    const clientId = process.env.DISCORD_CLIENT_ID;
    const clientSecret = process.env.DISCORD_CLIENT_SECRET;
    const redirectUri = process.env.DISCORD_REDIRECT_URI;

    if (!clientId || !clientSecret || !redirectUri) {
        throw new Error('Discord OAuth2 not configured');
    }

    const params = new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: 'authorization_code',
        code: code,
        redirect_uri: redirectUri
    });

    try {
        const response = await axios.post(`${DISCORD_OAUTH_URL}/token`, params.toString(), {
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded'
            }
        });

        return response.data;
    } catch (error) {
        console.error('Token exchange error:', error.response?.data || error.message);
        throw new Error('Failed to exchange authorization code');
    }
}

/**
 * Refresh access token
 * @param {string} refreshToken - Refresh token
 * @returns {Promise<Object>} New token response
 */
async function refreshAccessToken(refreshToken) {
    const clientId = process.env.DISCORD_CLIENT_ID;
    const clientSecret = process.env.DISCORD_CLIENT_SECRET;

    if (!clientId || !clientSecret) {
        throw new Error('Discord OAuth2 not configured');
    }

    const params = new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: 'refresh_token',
        refresh_token: refreshToken
    });

    try {
        const response = await axios.post(`${DISCORD_OAUTH_URL}/token`, params.toString(), {
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded'
            }
        });

        return response.data;
    } catch (error) {
        console.error('Token refresh error:', error.response?.data || error.message);
        throw new Error('Failed to refresh access token');
    }
}

/**
 * Get current user info from Discord
 * @param {string} accessToken - Access token
 * @returns {Promise<Object>} User object
 */
async function getUser(accessToken) {
    try {
        const response = await axios.get(`${DISCORD_API}/users/@me`, {
            headers: {
                Authorization: `Bearer ${accessToken}`
            }
        });

        return response.data;
    } catch (error) {
        console.error('Get user error:', error.response?.data || error.message);
        throw new Error('Failed to get user info');
    }
}

/**
 * Get user's guilds from Discord
 * @param {string} accessToken - Access token
 * @returns {Promise<Array>} Array of guild objects
 */
async function getUserGuilds(accessToken) {
    try {
        const response = await axios.get(`${DISCORD_API}/users/@me/guilds`, {
            headers: {
                Authorization: `Bearer ${accessToken}`
            }
        });

        return response.data;
    } catch (error) {
        console.error('Get guilds error:', error.response?.data || error.message);
        throw new Error('Failed to get user guilds');
    }
}

/**
 * Revoke access token
 * @param {string} accessToken - Token to revoke
 */
async function revokeToken(accessToken) {
    const clientId = process.env.DISCORD_CLIENT_ID;
    const clientSecret = process.env.DISCORD_CLIENT_SECRET;

    if (!clientId || !clientSecret) return;

    const params = new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        token: accessToken
    });

    try {
        await axios.post(`${DISCORD_OAUTH_URL}/token/revoke`, params.toString(), {
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded'
            }
        });
    } catch (error) {
        console.error('Token revoke error:', error.response?.data || error.message);
    }
}

/**
 * Validate that required OAuth2 config exists
 * @returns {boolean}
 */
function isConfigured() {
    return !!(
        process.env.DISCORD_CLIENT_ID &&
        process.env.DISCORD_CLIENT_SECRET &&
        process.env.DISCORD_REDIRECT_URI
    );
}

module.exports = {
    getAuthorizationUrl,
    exchangeCode,
    refreshAccessToken,
    getUser,
    getUserGuilds,
    revokeToken,
    isConfigured
};
