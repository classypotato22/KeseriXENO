import { useState, useEffect, useCallback } from 'react';

const API_BASE = '/api/guilds';

/**
 * Custom hook for managing guild configuration
 * @param {string} guildId - Guild ID
 * @returns {object} Guild config state and methods
 */
export function useGuildConfig(guildId) {
    const [config, setConfig] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [permissionLevel, setPermissionLevel] = useState(0);
    const [isReadOnly, setIsReadOnly] = useState(true);
    const [availableGames, setAvailableGames] = useState([]);

    // Fetch guild configuration
    const fetchConfig = useCallback(async () => {
        if (!guildId) return;
        
        setLoading(true);
        setError(null);
        
        try {
            const response = await fetch(`${API_BASE}/${guildId}`, {
                credentials: 'include'
            });
            
            if (!response.ok) {
                throw new Error(await response.text());
            }
            
            const data = await response.json();
            setConfig(data.config);
            setPermissionLevel(data.permissionLevel);
            setIsReadOnly(data.isReadOnly);
            setAvailableGames(data.availableGames || []);
            
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }, [guildId]);

    // Update guild configuration
    const updateConfig = useCallback(async (updates) => {
        if (!guildId || isReadOnly) return { success: false, error: 'Read-only access' };
        
        try {
            const response = await fetch(`${API_BASE}/${guildId}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'include',
                body: JSON.stringify(updates)
            });
            
            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(errorData.error || 'Update failed');
            }
            
            const data = await response.json();
            setConfig(data.config);
            return { success: true };
            
        } catch (err) {
            return { success: false, error: err.message };
        }
    }, [guildId, isReadOnly]);

    // Fetch on mount and when guildId changes
    useEffect(() => {
        fetchConfig();
    }, [fetchConfig]);

    return {
        config,
        loading,
        error,
        permissionLevel,
        isReadOnly,
        availableGames,
        refresh: fetchConfig,
        updateConfig
    };
}

/**
 * Custom hook for managing game configurations
 * @param {string} guildId - Guild ID
 * @returns {object} Game config state and methods
 */
export function useGameConfigs(guildId) {
    const [games, setGames] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    // Fetch all game configurations
    const fetchGames = useCallback(async () => {
        if (!guildId) return;
        
        setLoading(true);
        setError(null);
        
        try {
            const response = await fetch(`${API_BASE}/${guildId}/games`, {
                credentials: 'include'
            });
            
            if (!response.ok) {
                throw new Error(await response.text());
            }
            
            const data = await response.json();
            setGames(data.games || []);
            
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }, [guildId]);

    // Update a game configuration
    const updateGame = useCallback(async (gameId, updates) => {
        if (!guildId) return { success: false, error: 'No guild selected' };
        
        try {
            const response = await fetch(`${API_BASE}/${guildId}/games/${gameId}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'include',
                body: JSON.stringify(updates)
            });
            
            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(errorData.error || 'Update failed');
            }
            
            const data = await response.json();
            
            // Update local state
            setGames(prev => prev.map(game => 
                game.id === gameId 
                    ? { ...game, config: data.config }
                    : game
            ));
            
            return { success: true };
            
        } catch (err) {
            return { success: false, error: err.message };
        }
    }, [guildId]);

    // Toggle a game
    const toggleGame = useCallback(async (gameId, enabled) => {
        if (!guildId) return { success: false, error: 'No guild selected' };
        
        try {
            const response = await fetch(`${API_BASE}/${guildId}/games/${gameId}/toggle`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'include',
                body: JSON.stringify({ enabled })
            });
            
            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(errorData.error || 'Toggle failed');
            }
            
            // Update local state
            setGames(prev => prev.map(game => 
                game.id === gameId 
                    ? { ...game, config: { ...game.config, enabled } }
                    : game
            ));
            
            return { success: true };
            
        } catch (err) {
            return { success: false, error: err.message };
        }
    }, [guildId]);

    useEffect(() => {
        fetchGames();
    }, [fetchGames]);

    return {
        games,
        loading,
        error,
        refresh: fetchGames,
        updateGame,
        toggleGame
    };
}

/**
 * Custom hook for managing channel configurations
 * @param {string} guildId - Guild ID
 * @returns {object} Channel config state and methods
 */
export function useChannelConfigs(guildId) {
    const [channels, setChannels] = useState({});
    const [blacklistedChannels, setBlacklistedChannels] = useState([]);
    const [casinoOnlyChannels, setCasinoOnlyChannels] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    // Fetch channel configurations
    const fetchChannels = useCallback(async () => {
        if (!guildId) return;
        
        setLoading(true);
        setError(null);
        
        try {
            const response = await fetch(`${API_BASE}/${guildId}/channels`, {
                credentials: 'include'
            });
            
            if (!response.ok) {
                throw new Error(await response.text());
            }
            
            const data = await response.json();
            setChannels(data.channels || {});
            setBlacklistedChannels(data.blacklistedChannels || []);
            setCasinoOnlyChannels(data.casinoOnlyChannels || []);
            
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }, [guildId]);

    // Update a channel configuration
    const updateChannel = useCallback(async (channelId, updates) => {
        if (!guildId) return { success: false, error: 'No guild selected' };
        
        try {
            const response = await fetch(`${API_BASE}/${guildId}/channels/${channelId}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'include',
                body: JSON.stringify(updates)
            });
            
            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(errorData.error || 'Update failed');
            }
            
            const data = await response.json();
            
            setChannels(prev => ({
                ...prev,
                [channelId]: data.config
            }));
            
            return { success: true };
            
        } catch (err) {
            return { success: false, error: err.message };
        }
    }, [guildId]);

    // Toggle channel blacklist
    const toggleBlacklist = useCallback(async (channelId, blacklisted) => {
        if (!guildId) return { success: false, error: 'No guild selected' };
        
        try {
            const response = await fetch(`${API_BASE}/${guildId}/channels/${channelId}/blacklist`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'include',
                body: JSON.stringify({ blacklisted })
            });
            
            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(errorData.error || 'Toggle failed');
            }
            
            setBlacklistedChannels(prev => 
                blacklisted 
                    ? [...prev, channelId]
                    : prev.filter(id => id !== channelId)
            );
            
            return { success: true };
            
        } catch (err) {
            return { success: false, error: err.message };
        }
    }, [guildId]);

    useEffect(() => {
        fetchChannels();
    }, [fetchChannels]);

    return {
        channels,
        blacklistedChannels,
        casinoOnlyChannels,
        loading,
        error,
        refresh: fetchChannels,
        updateChannel,
        toggleBlacklist
    };
}

/**
 * Custom hook for managing audit logs
 * @param {string} guildId - Guild ID
 * @returns {object} Audit log state and methods
 */
export function useAuditLogs(guildId) {
    const [logs, setLogs] = useState([]);
    const [total, setTotal] = useState(0);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [filters, setFilters] = useState({ limit: 50, skip: 0 });

    // Fetch audit logs
    const fetchLogs = useCallback(async (options = {}) => {
        if (!guildId) return;
        
        setLoading(true);
        setError(null);
        
        const params = new URLSearchParams({
            limit: options.limit || filters.limit,
            skip: options.skip || filters.skip,
            ...(options.category && { category: options.category }),
            ...(options.action && { action: options.action })
        });
        
        try {
            const response = await fetch(`${API_BASE}/${guildId}/audit?${params}`, {
                credentials: 'include'
            });
            
            if (!response.ok) {
                throw new Error(await response.text());
            }
            
            const data = await response.json();
            setLogs(data.logs || []);
            setTotal(data.total || 0);
            
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }, [guildId, filters]);

    // Load more logs
    const loadMore = useCallback(() => {
        setFilters(prev => ({
            ...prev,
            skip: prev.skip + prev.limit
        }));
    }, []);

    // Reset and filter
    const applyFilters = useCallback((newFilters) => {
        setFilters(prev => ({
            ...prev,
            ...newFilters,
            skip: 0
        }));
    }, []);

    useEffect(() => {
        fetchLogs();
    }, [fetchLogs]);

    return {
        logs,
        total,
        loading,
        error,
        filters,
        refresh: fetchLogs,
        loadMore,
        applyFilters
    };
}

/**
 * Custom hook for managing banned users
 * @param {string} guildId - Guild ID
 * @returns {object} Ban management state and methods
 */
export function useBanManagement(guildId) {
    const [bans, setBans] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    // Fetch bans
    const fetchBans = useCallback(async () => {
        if (!guildId) return;
        
        setLoading(true);
        setError(null);
        
        try {
            const response = await fetch(`${API_BASE}/${guildId}/bans`, {
                credentials: 'include'
            });
            
            if (!response.ok) {
                throw new Error(await response.text());
            }
            
            const data = await response.json();
            setBans(data.bans || []);
            
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }, [guildId]);

    // Ban a user
    const banUser = useCallback(async (userId, reason, duration = 0) => {
        if (!guildId) return { success: false, error: 'No guild selected' };
        
        try {
            const response = await fetch(`${API_BASE}/${guildId}/bans`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'include',
                body: JSON.stringify({ userId, reason, duration })
            });
            
            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(errorData.error || 'Ban failed');
            }
            
            const data = await response.json();
            setBans(prev => [...prev, data.ban]);
            
            return { success: true };
            
        } catch (err) {
            return { success: false, error: err.message };
        }
    }, [guildId]);

    // Unban a user
    const unbanUser = useCallback(async (userId) => {
        if (!guildId) return { success: false, error: 'No guild selected' };
        
        try {
            const response = await fetch(`${API_BASE}/${guildId}/bans/${userId}`, {
                method: 'DELETE',
                credentials: 'include'
            });
            
            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(errorData.error || 'Unban failed');
            }
            
            setBans(prev => prev.filter(ban => ban.userId !== userId));
            
            return { success: true };
            
        } catch (err) {
            return { success: false, error: err.message };
        }
    }, [guildId]);

    useEffect(() => {
        fetchBans();
    }, [fetchBans]);

    return {
        bans,
        loading,
        error,
        refresh: fetchBans,
        banUser,
        unbanUser
    };
}

export default {
    useGuildConfig,
    useGameConfigs,
    useChannelConfigs,
    useAuditLogs,
    useBanManagement
};
