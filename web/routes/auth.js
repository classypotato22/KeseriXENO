/**
 * Authentication Routes
 * 
 * Handles Discord OAuth2 flow:
 * - /api/auth/discord - Initiate OAuth
 * - /api/auth/discord/callback - Handle callback
 * - /api/auth/logout - Destroy session
 * - /api/auth/me - Get current user
 */

const express = require('express');
const router = express.Router();
const crypto = require('crypto');

const discordOAuth = require('../auth/discord');
const { requireAuth, regenerateSession, destroySession } = require('../auth/session');
const { authLimiter } = require('../middleware/rateLimiter');
const User = require('../models/User');
const Balance = require('../models/Balance');

/**
 * GET /api/auth/discord
 * Redirect to Discord OAuth authorization page
 */
router.get('/discord', authLimiter, (req, res) => {
    try {
        // Generate state for CSRF protection
        const state = crypto.randomBytes(16).toString('hex');
        req.session.oauthState = state;

        const authUrl = discordOAuth.getAuthorizationUrl(state);
        res.redirect(authUrl);
    } catch (error) {
        console.error('OAuth init error:', error);
        res.redirect('/?error=oauth_init_failed');
    }
});

/**
 * GET /api/auth/discord/callback
 * Handle OAuth callback from Discord
 */
router.get('/discord/callback', authLimiter, async (req, res) => {
    try {
        const { code, state, error: oauthError } = req.query;

        // Check for OAuth errors
        if (oauthError) {
            console.error('OAuth error from Discord:', oauthError);
            return res.redirect('/?error=access_denied');
        }

        // Validate state
        if (!state || state !== req.session.oauthState) {
            console.error('Invalid OAuth state');
            return res.redirect('/?error=invalid_state');
        }

        // Clear state
        delete req.session.oauthState;

        if (!code) {
            return res.redirect('/?error=no_code');
        }

        // Exchange code for tokens
        const tokens = await discordOAuth.exchangeCode(code);

        // Get user info
        const discordUser = await discordOAuth.getUser(tokens.access_token);

        // Get user guilds (optional)
        let guilds = [];
        try {
            guilds = await discordOAuth.getUserGuilds(tokens.access_token);
        } catch {
            // Non-critical error
        }

        // Find or create user
        const user = await User.findOrCreateByDiscord(discordUser, tokens);

        // Update guilds info - preserve all fields needed for permission checking
        user.guilds = guilds.map(g => ({
            id: g.id,
            name: g.name,
            icon: g.icon,
            owner: g.owner,
            permissions: g.permissions, // Keep the full permissions string
            isAdmin: (BigInt(g.permissions || '0') & BigInt(0x8)) === BigInt(0x8) // ADMINISTRATOR permission
        }));
        await user.save();

        // Set session with updated guilds
        const publicProfile = user.getPublicProfile();
        publicProfile.guilds = user.guilds; // Include full guilds data in session
        req.session.user = publicProfile;

        // Ensure balance exists
        await Balance.getOrCreate(discordUser.id);

        // Regenerate session for security
        await regenerateSession(req);

        // Redirect to dashboard
        res.redirect('/dashboard');

    } catch (error) {
        console.error('OAuth callback error:', error);
        res.redirect('/?error=auth_failed');
    }
});

/**
 * POST /api/auth/logout
 * Destroy session and logout
 */
router.post('/logout', requireAuth, async (req, res) => {
    try {
        await destroySession(req);
        res.clearCookie('casino.sid');
        res.json({ success: true });
    } catch (error) {
        console.error('Logout error:', error);
        res.status(500).json({ error: 'Logout failed' });
    }
});

/**
 * GET /api/auth/me
 * Get current authenticated user
 */
router.get('/me', (req, res) => {
    if (!req.session?.user) {
        return res.status(401).json({ authenticated: false });
    }

    res.json({
        authenticated: true,
        user: req.session.user,
        csrfToken: req.session.csrfToken
    });
});

/**
 * POST /api/auth/refresh
 * Refresh access token (if needed)
 */
router.post('/refresh', requireAuth, async (req, res) => {
    try {
        const user = await User.findOne({ discordId: req.session.user.discordId });

        if (!user || !user.refreshToken) {
            return res.status(400).json({ error: 'No refresh token available' });
        }

        // Check if token is expired or about to expire
        const expiresIn = user.tokenExpiry ? user.tokenExpiry.getTime() - Date.now() : 0;

        if (expiresIn > 5 * 60 * 1000) {
            // Token still valid for more than 5 minutes
            return res.json({ refreshed: false, message: 'Token still valid' });
        }

        // Refresh the token
        const tokens = await discordOAuth.refreshAccessToken(user.refreshToken);

        user.accessToken = tokens.access_token;
        user.refreshToken = tokens.refresh_token;
        user.tokenExpiry = new Date(Date.now() + tokens.expires_in * 1000);
        await user.save();

        res.json({ refreshed: true });

    } catch (error) {
        console.error('Token refresh error:', error);
        res.status(500).json({ error: 'Failed to refresh token' });
    }
});

/**
 * POST /api/auth/refresh-guilds
 * Refresh user's guild list from Discord
 */
router.post('/refresh-guilds', requireAuth, async (req, res) => {
    try {
        const user = await User.findOne({ discordId: req.session.user.discordId });

        if (!user || !user.accessToken) {
            return res.status(400).json({ error: 'No access token available. Please log in again.' });
        }

        // Fetch fresh guild data from Discord
        let guilds = [];
        try {
            guilds = await discordOAuth.getUserGuilds(user.accessToken);
        } catch (err) {
            console.error('Failed to fetch guilds:', err);
            return res.status(500).json({ error: 'Failed to fetch guilds from Discord. Please log in again.' });
        }

        // Update user's guilds with all fields
        user.guilds = guilds.map(g => ({
            id: g.id,
            name: g.name,
            icon: g.icon,
            owner: g.owner,
            permissions: g.permissions,
            isAdmin: (BigInt(g.permissions || '0') & BigInt(0x8)) === BigInt(0x8)
        }));
        await user.save();

        // Update session
        req.session.user.guilds = user.guilds;
        
        console.log('[Auth] Refreshed guilds for user', user.discordId, '- found', guilds.length, 'guilds');
        console.log('[Auth] Sample guild:', JSON.stringify(user.guilds[0]));

        res.json({ 
            success: true, 
            guildsCount: guilds.length 
        });

    } catch (error) {
        console.error('Refresh guilds error:', error);
        res.status(500).json({ error: 'Failed to refresh guilds' });
    }
});

module.exports = router;
