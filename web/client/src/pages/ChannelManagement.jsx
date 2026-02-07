import { useState, useEffect, useMemo } from 'react';
import { useGuildContext } from '../hooks/useGuildContext';
import { useChannelConfigs } from '../hooks/useGuildConfig';
import './ChannelManagement.css';

/**
 * Channel Management Panel
 * Configure game permissions and settings per channel
 */
function ChannelManagement() {
    const { selectedGuild } = useGuildContext();
    const { 
        channels, 
        blacklistedChannels, 
        casinoOnlyChannels,
        loading, 
        error, 
        refresh,
        updateChannel,
        toggleBlacklist 
    } = useChannelConfigs(selectedGuild?.id);

    const [guildChannels, setGuildChannels] = useState([]);
    const [selectedChannel, setSelectedChannel] = useState(null);
    const [editedConfig, setEditedConfig] = useState({});
    const [saving, setSaving] = useState(false);
    const [saveMessage, setSaveMessage] = useState(null);
    const [searchTerm, setSearchTerm] = useState('');
    const [filter, setFilter] = useState('all'); // all, text, voice, category

    // Fetch guild channels from Discord
    useEffect(() => {
        if (!selectedGuild?.id) return;
        
        // In a real app, this would fetch from an API endpoint
        // For now, we'll use mock data or data from the config
        const fetchChannels = async () => {
            try {
                const response = await fetch(`/api/guilds/${selectedGuild.id}/discord-channels`, {
                    credentials: 'include'
                });
                
                if (response.ok) {
                    const data = await response.json();
                    setGuildChannels(data.channels || []);
                }
            } catch (err) {
                console.error('Failed to fetch channels:', err);
            }
        };
        
        fetchChannels();
    }, [selectedGuild?.id]);

    // Filter channels
    const filteredChannels = useMemo(() => {
        return guildChannels.filter(channel => {
            // Filter by type
            if (filter === 'text' && channel.type !== 0) return false;
            if (filter === 'voice' && channel.type !== 2) return false;
            if (filter === 'category' && channel.type !== 4) return false;
            
            // Filter by search
            if (searchTerm && !channel.name.toLowerCase().includes(searchTerm.toLowerCase())) {
                return false;
            }
            
            return true;
        });
    }, [guildChannels, filter, searchTerm]);

    // Select channel for editing
    const selectChannel = (channel) => {
        setSelectedChannel(channel);
        setEditedConfig(channels[channel.id] || {});
        setSaveMessage(null);
    };

    // Handle config change
    const handleChange = (field, value) => {
        setEditedConfig(prev => ({
            ...prev,
            [field]: value
        }));
    };

    // Handle game toggle
    const handleGameToggle = (gameId, enabled) => {
        setEditedConfig(prev => ({
            ...prev,
            games: {
                ...prev.games,
                [gameId]: { ...prev.games?.[gameId], enabled }
            }
        }));
    };

    // Save channel config
    const saveConfig = async () => {
        if (!selectedChannel) return;
        
        setSaving(true);
        const result = await updateChannel(selectedChannel.id, editedConfig);
        setSaving(false);
        
        if (result.success) {
            showMessage('success', 'Channel configuration saved');
        } else {
            showMessage('error', result.error);
        }
    };

    // Toggle channel blacklist
    const handleBlacklistToggle = async (channel) => {
        const isBlacklisted = blacklistedChannels.includes(channel.id);
        
        setSaving(true);
        const result = await toggleBlacklist(channel.id, !isBlacklisted);
        setSaving(false);
        
        if (result.success) {
            showMessage('success', `Channel ${isBlacklisted ? 'removed from' : 'added to'} blacklist`);
        } else {
            showMessage('error', result.error);
        }
    };

    // Show message helper
    const showMessage = (type, text) => {
        setSaveMessage({ type, text });
        setTimeout(() => setSaveMessage(null), 3000);
    };

    // Get channel icon
    const getChannelIcon = (type) => {
        switch (type) {
            case 0: return '#'; // Text
            case 2: return '🔊'; // Voice
            case 4: return '📁'; // Category
            case 5: return '📢'; // Announcement
            case 13: return '🎭'; // Stage
            case 15: return '💬'; // Forum
            default: return '#';
        }
    };

    if (!selectedGuild) {
        return (
            <div className="channel-mgmt-empty">
                <div className="empty-icon">📺</div>
                <h2>Select a Server</h2>
                <p>Choose a server from the sidebar to manage channel configurations.</p>
            </div>
        );
    }

    if (loading) {
        return (
            <div className="channel-mgmt-loading">
                <div className="spinner"></div>
                <p>Loading channels...</p>
            </div>
        );
    }

    return (
        <div className="channel-management">
            {/* Header */}
            <div className="mgmt-header">
                <h1>Channel Management</h1>
                <p>Configure which channels can use games and customize per-channel settings.</p>
            </div>

            {saveMessage && (
                <div className={`mgmt-message ${saveMessage.type}`}>
                    {saveMessage.text}
                </div>
            )}

            {/* Quick Stats */}
            <div className="channel-stats">
                <div className="stat">
                    <span className="stat-value">{guildChannels.length}</span>
                    <span className="stat-label">Total Channels</span>
                </div>
                <div className="stat">
                    <span className="stat-value">{blacklistedChannels.length}</span>
                    <span className="stat-label">Blacklisted</span>
                </div>
                <div className="stat">
                    <span className="stat-value">{casinoOnlyChannels.length}</span>
                    <span className="stat-label">Casino Only</span>
                </div>
                <div className="stat">
                    <span className="stat-value">{Object.keys(channels).length}</span>
                    <span className="stat-label">Configured</span>
                </div>
            </div>

            {/* Search and Filter */}
            <div className="channel-toolbar">
                <div className="search-box">
                    <span className="search-icon">🔍</span>
                    <input 
                        type="text"
                        placeholder="Search channels..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                    />
                </div>
                <div className="filter-tabs">
                    <button 
                        className={filter === 'all' ? 'active' : ''}
                        onClick={() => setFilter('all')}
                    >
                        All
                    </button>
                    <button 
                        className={filter === 'text' ? 'active' : ''}
                        onClick={() => setFilter('text')}
                    >
                        Text
                    </button>
                    <button 
                        className={filter === 'voice' ? 'active' : ''}
                        onClick={() => setFilter('voice')}
                    >
                        Voice
                    </button>
                </div>
            </div>

            <div className="channel-layout">
                {/* Channels List */}
                <div className="channels-list">
                    {filteredChannels.length === 0 ? (
                        <div className="no-channels">
                            <p>No channels found</p>
                        </div>
                    ) : (
                        filteredChannels.map(channel => {
                            const isBlacklisted = blacklistedChannels.includes(channel.id);
                            const hasConfig = channels[channel.id];
                            const isCasinoOnly = casinoOnlyChannels.includes(channel.id);
                            
                            return (
                                <div 
                                    key={channel.id}
                                    className={`channel-item ${selectedChannel?.id === channel.id ? 'selected' : ''} ${isBlacklisted ? 'blacklisted' : ''}`}
                                    onClick={() => selectChannel(channel)}
                                >
                                    <span className="channel-icon">{getChannelIcon(channel.type)}</span>
                                    <div className="channel-info">
                                        <span className="channel-name">{channel.name}</span>
                                        <div className="channel-badges">
                                            {isBlacklisted && <span className="badge blacklist">Blacklisted</span>}
                                            {isCasinoOnly && <span className="badge casino-only">Casino Only</span>}
                                            {hasConfig && <span className="badge configured">Configured</span>}
                                        </div>
                                    </div>
                                    <button 
                                        className={`blacklist-btn ${isBlacklisted ? 'active' : ''}`}
                                        onClick={(e) => { e.stopPropagation(); handleBlacklistToggle(channel); }}
                                        disabled={saving}
                                        title={isBlacklisted ? 'Remove from blacklist' : 'Add to blacklist'}
                                    >
                                        {isBlacklisted ? '🚫' : '✅'}
                                    </button>
                                </div>
                            );
                        })
                    )}
                </div>

                {/* Channel Config Editor */}
                <div className="channel-editor">
                    {selectedChannel ? (
                        <>
                            <div className="editor-header">
                                <div className="channel-title">
                                    <span className="icon">{getChannelIcon(selectedChannel.type)}</span>
                                    <div>
                                        <h2>{selectedChannel.name}</h2>
                                        <p>Configure settings for this channel</p>
                                    </div>
                                </div>
                                <button 
                                    className="btn btn-primary"
                                    onClick={saveConfig}
                                    disabled={saving}
                                >
                                    {saving ? 'Saving...' : 'Save Changes'}
                                </button>
                            </div>

                            <div className="editor-content">
                                {/* Channel Status */}
                                <div className="config-section">
                                    <h3>Channel Status</h3>
                                    <div className="form-group">
                                        <label className="toggle-label">
                                            <span>Allow Bot Commands</span>
                                            <input 
                                                type="checkbox"
                                                checked={!blacklistedChannels.includes(selectedChannel.id)}
                                                onChange={() => handleBlacklistToggle(selectedChannel)}
                                            />
                                            <span className="toggle-switch"></span>
                                        </label>
                                    </div>
                                    <div className="form-group">
                                        <label className="toggle-label">
                                            <span>Casino-Only Mode</span>
                                            <input 
                                                type="checkbox"
                                                checked={editedConfig.casinoOnly ?? false}
                                                onChange={(e) => handleChange('casinoOnly', e.target.checked)}
                                            />
                                            <span className="toggle-switch"></span>
                                        </label>
                                        <p className="help-text">Only casino/game commands work in this channel</p>
                                    </div>
                                </div>

                                {/* Bet Limits Override */}
                                <div className="config-section">
                                    <h3>Bet Limits (Channel Override)</h3>
                                    <div className="form-row">
                                        <div className="form-group">
                                            <label>Min Bet</label>
                                            <input 
                                                type="number"
                                                value={editedConfig.minBet ?? ''}
                                                onChange={(e) => handleChange('minBet', parseInt(e.target.value) || null)}
                                                placeholder="Use server default"
                                                min="0"
                                            />
                                        </div>
                                        <div className="form-group">
                                            <label>Max Bet</label>
                                            <input 
                                                type="number"
                                                value={editedConfig.maxBet ?? ''}
                                                onChange={(e) => handleChange('maxBet', parseInt(e.target.value) || null)}
                                                placeholder="Use server default"
                                                min="0"
                                            />
                                        </div>
                                    </div>
                                </div>

                                {/* Cooldown Override */}
                                <div className="config-section">
                                    <h3>Cooldown Multiplier</h3>
                                    <div className="form-group">
                                        <label>Multiplier</label>
                                        <input 
                                            type="number"
                                            value={editedConfig.cooldownMultiplier ?? 1}
                                            onChange={(e) => handleChange('cooldownMultiplier', parseFloat(e.target.value) || 1)}
                                            min="0"
                                            max="10"
                                            step="0.1"
                                        />
                                        <p className="help-text">
                                            1.0 = normal, 0.5 = half cooldowns, 2.0 = double cooldowns
                                        </p>
                                    </div>
                                </div>

                                {/* Game Overrides */}
                                <div className="config-section">
                                    <h3>Game Overrides</h3>
                                    <p className="section-desc">
                                        Enable or disable specific games in this channel
                                    </p>
                                    <div className="games-override-grid">
                                        {['blackjack', 'poker', 'roulette', 'slotmachine', 'dice', 'mines', 'duel'].map(gameId => {
                                            const gameConfig = editedConfig.games?.[gameId] || {};
                                            const isEnabled = gameConfig.enabled ?? null;
                                            
                                            return (
                                                <div key={gameId} className="game-override-item">
                                                    <span className="game-name">{gameId}</span>
                                                    <select 
                                                        value={isEnabled === null ? 'default' : isEnabled ? 'enabled' : 'disabled'}
                                                        onChange={(e) => {
                                                            const value = e.target.value;
                                                            if (value === 'default') {
                                                                const newGames = { ...editedConfig.games };
                                                                delete newGames[gameId];
                                                                handleChange('games', newGames);
                                                            } else {
                                                                handleGameToggle(gameId, value === 'enabled');
                                                            }
                                                        }}
                                                    >
                                                        <option value="default">Use Default</option>
                                                        <option value="enabled">Enabled</option>
                                                        <option value="disabled">Disabled</option>
                                                    </select>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>

                                {/* Slowmode */}
                                <div className="config-section">
                                    <h3>Bot Slowmode</h3>
                                    <div className="form-group">
                                        <label>Seconds between commands</label>
                                        <input 
                                            type="number"
                                            value={editedConfig.slowmode ?? 0}
                                            onChange={(e) => handleChange('slowmode', parseInt(e.target.value) || 0)}
                                            min="0"
                                            max="3600"
                                        />
                                        <p className="help-text">
                                            0 = no slowmode. This applies to all bot commands in this channel.
                                        </p>
                                    </div>
                                </div>
                            </div>
                        </>
                    ) : (
                        <div className="editor-empty">
                            <div className="empty-icon">📝</div>
                            <h2>Select a Channel</h2>
                            <p>Choose a channel from the list to configure its settings.</p>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

export default ChannelManagement;
