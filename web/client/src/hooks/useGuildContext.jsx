import { useState, useCallback, createContext, useContext } from 'react';

// Create context for guild selection
const GuildContext = createContext(null);

/**
 * Provider component for guild context
 */
export function GuildProvider({ children }) {
    const [selectedGuild, setSelectedGuild] = useState(null);
    const [guilds, setGuilds] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [botClientId, setBotClientId] = useState(null);

    // Fetch user's guilds
    const fetchGuilds = useCallback(async () => {
        setLoading(true);
        setError(null);
        
        try {
            // First try to refresh guilds from Discord
            try {
                await fetch('/api/auth/refresh-guilds', {
                    method: 'POST',
                    credentials: 'include'
                });
            } catch (e) {
                // Ignore - will use cached data
            }
            
            const response = await fetch('/api/guilds', {
                credentials: 'include'
            });
            
            if (!response.ok) {
                throw new Error(await response.text());
            }
            
            const data = await response.json();
            setGuilds(data.guilds || []);
            setBotClientId(data.botClientId || null);
            
            // Auto-select first guild that has the bot if none selected
            if (!selectedGuild && data.guilds?.length > 0) {
                // Prefer guilds with bot in them
                const guildWithBot = data.guilds.find(g => g.botInGuild);
                setSelectedGuild(guildWithBot || data.guilds[0]);
            }
            
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }, [selectedGuild]);

    // Generate bot invite URL for a specific guild
    const getInviteUrl = useCallback((guildId) => {
        if (!botClientId) return null;
        const permissions = '8'; // Administrator (or use specific permissions)
        return `https://discord.com/api/oauth2/authorize?client_id=${botClientId}&permissions=${permissions}&scope=bot%20applications.commands&guild_id=${guildId}&disable_guild_select=true`;
    }, [botClientId]);

    const value = {
        selectedGuild,
        setSelectedGuild,
        guilds,
        loading,
        error,
        fetchGuilds,
        botClientId,
        getInviteUrl
    };

    return (
        <GuildContext.Provider value={value}>
            {children}
        </GuildContext.Provider>
    );
}

/**
 * Custom hook to access guild context
 */
export function useGuildContext() {
    const context = useContext(GuildContext);
    if (!context) {
        throw new Error('useGuildContext must be used within a GuildProvider');
    }
    return context;
}

export default { GuildProvider, useGuildContext };
