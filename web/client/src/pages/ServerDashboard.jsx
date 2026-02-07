import { useState, useEffect } from 'react';
import { useGuildContext } from '../hooks/useGuildContext';
import { useGuildConfig, useGameConfigs } from '../hooks/useGuildConfig';
import './ServerDashboard.css';

/**
 * Main Server Dashboard component
 * Displays overview of server configuration and quick stats
 */
function ServerDashboard() {
    const { selectedGuild } = useGuildContext();
    const { config, loading, error, permissionLevel, isReadOnly, updateConfig, refresh } = useGuildConfig(selectedGuild?.id);
    const { games } = useGameConfigs(selectedGuild?.id);
    
    const [saving, setSaving] = useState(false);
    const [saveMessage, setSaveMessage] = useState(null);

    // Quick stat calculations
    const stats = {
        enabledGames: games.filter(g => g.config?.enabled).length,
        totalGames: games.length,
        isPaused: config?.economy?.paused || false,
        botEnabled: config?.enabled ?? true
    };

    // Toggle bot enabled status
    const toggleBotEnabled = async () => {
        setSaving(true);
        const result = await updateConfig({ enabled: !stats.botEnabled });
        setSaving(false);
        
        if (result.success) {
            setSaveMessage({ type: 'success', text: `Bot ${stats.botEnabled ? 'disabled' : 'enabled'} successfully` });
        } else {
            setSaveMessage({ type: 'error', text: result.error });
        }
        
        setTimeout(() => setSaveMessage(null), 3000);
    };

    // Toggle games paused status
    const toggleGamesPaused = async () => {
        setSaving(true);
        const result = await updateConfig({
            'economy.paused': !stats.isPaused,
            'economy.pauseReason': stats.isPaused ? '' : 'Paused by admin'
        });
        setSaving(false);
        
        if (result.success) {
            setSaveMessage({ type: 'success', text: `Games ${stats.isPaused ? 'resumed' : 'paused'} successfully` });
        } else {
            setSaveMessage({ type: 'error', text: result.error });
        }
        
        setTimeout(() => setSaveMessage(null), 3000);
    };

    // Update prefix
    const [newPrefix, setNewPrefix] = useState('');
    
    useEffect(() => {
        if (config?.prefix) {
            setNewPrefix(config.prefix);
        }
    }, [config?.prefix]);

    const updatePrefix = async () => {
        if (!newPrefix || newPrefix === config?.prefix) return;
        
        setSaving(true);
        const result = await updateConfig({ prefix: newPrefix });
        setSaving(false);
        
        if (result.success) {
            setSaveMessage({ type: 'success', text: 'Prefix updated successfully' });
        } else {
            setSaveMessage({ type: 'error', text: result.error });
        }
        
        setTimeout(() => setSaveMessage(null), 3000);
    };

    if (!selectedGuild) {
        return (
            <div className="dashboard-empty">
                <div className="empty-icon">🎰</div>
                <h2>Select a Server</h2>
                <p>Choose a server from the sidebar to view and manage its configuration.</p>
            </div>
        );
    }

    if (loading) {
        return (
            <div className="dashboard-loading">
                <div className="spinner"></div>
                <p>Loading server configuration...</p>
            </div>
        );
    }

    if (error) {
        return (
            <div className="dashboard-error">
                <div className="error-icon">⚠️</div>
                <h2>Error Loading Configuration</h2>
                <p>{error}</p>
                <button onClick={refresh} className="btn btn-primary">Retry</button>
            </div>
        );
    }

    const permissionLabels = ['User', 'Trusted', 'Economy Manager', 'Manager', 'Admin', 'Owner'];

    return (
        <div className="server-dashboard">
            {/* Header */}
            <div className="dashboard-header">
                <div className="server-info">
                    {selectedGuild.icon ? (
                        <img 
                            src={`https://cdn.discordapp.com/icons/${selectedGuild.id}/${selectedGuild.icon}.png`}
                            alt={selectedGuild.name}
                            className="server-icon"
                        />
                    ) : (
                        <div className="server-icon-placeholder">
                            {selectedGuild.name.charAt(0).toUpperCase()}
                        </div>
                    )}
                    <div className="server-details">
                        <h1>{selectedGuild.name}</h1>
                        <span className="permission-badge">
                            {permissionLabels[permissionLevel] || 'Unknown'}
                        </span>
                        {isReadOnly && <span className="readonly-badge">Read Only</span>}
                    </div>
                </div>
                
                {saveMessage && (
                    <div className={`save-message ${saveMessage.type}`}>
                        {saveMessage.text}
                    </div>
                )}
            </div>

            {/* Quick Stats */}
            <div className="stats-grid">
                <div className={`stat-card ${stats.botEnabled ? 'active' : 'inactive'}`}>
                    <div className="stat-icon">{stats.botEnabled ? '✅' : '🔴'}</div>
                    <div className="stat-content">
                        <h3>Bot Status</h3>
                        <p>{stats.botEnabled ? 'Enabled' : 'Disabled'}</p>
                    </div>
                    {!isReadOnly && (
                        <button 
                            onClick={toggleBotEnabled}
                            disabled={saving}
                            className="stat-action"
                        >
                            {stats.botEnabled ? 'Disable' : 'Enable'}
                        </button>
                    )}
                </div>

                <div className={`stat-card ${stats.isPaused ? 'paused' : 'active'}`}>
                    <div className="stat-icon">{stats.isPaused ? '⏸️' : '▶️'}</div>
                    <div className="stat-content">
                        <h3>Games Status</h3>
                        <p>{stats.isPaused ? 'Paused' : 'Running'}</p>
                    </div>
                    {!isReadOnly && (
                        <button 
                            onClick={toggleGamesPaused}
                            disabled={saving}
                            className="stat-action"
                        >
                            {stats.isPaused ? 'Resume' : 'Pause'}
                        </button>
                    )}
                </div>

                <div className="stat-card">
                    <div className="stat-icon">🎮</div>
                    <div className="stat-content">
                        <h3>Games</h3>
                        <p>{stats.enabledGames} / {stats.totalGames} enabled</p>
                    </div>
                </div>

                <div className="stat-card">
                    <div className="stat-icon">💰</div>
                    <div className="stat-content">
                        <h3>Currency</h3>
                        <p>{config?.economy?.currencySymbol || '🪙'} {config?.economy?.currencyName || 'coins'}</p>
                    </div>
                </div>
            </div>

            {/* Configuration Cards */}
            <div className="config-section">
                <h2>Quick Settings</h2>
                
                <div className="config-grid">
                    {/* Prefix Card */}
                    <div className="config-card">
                        <h3>Bot Prefix</h3>
                        <p>The prefix used for commands in this server.</p>
                        <div className="input-group">
                            <input 
                                type="text"
                                value={newPrefix}
                                onChange={(e) => setNewPrefix(e.target.value)}
                                maxLength={5}
                                disabled={isReadOnly}
                                placeholder="!"
                            />
                            <button 
                                onClick={updatePrefix}
                                disabled={saving || isReadOnly || newPrefix === config?.prefix}
                                className="btn btn-primary"
                            >
                                Save
                            </button>
                        </div>
                    </div>

                    {/* Bet Limits Card */}
                    <div className="config-card">
                        <h3>Default Bet Limits</h3>
                        <p>Global bet limits applied to all games unless overridden.</p>
                        <div className="bet-limits">
                            <div className="bet-limit">
                                <label>Minimum</label>
                                <span>{config?.economy?.defaultBetLimits?.min?.toLocaleString() || 10}</span>
                            </div>
                            <div className="bet-limit">
                                <label>Maximum</label>
                                <span>{config?.economy?.defaultBetLimits?.max?.toLocaleString() || 100000}</span>
                            </div>
                        </div>
                    </div>

                    {/* Daily Bonus Card */}
                    <div className="config-card">
                        <h3>Daily Bonus</h3>
                        <p>Amount given to users with the daily command.</p>
                        <div className="daily-info">
                            <span className="amount">{config?.economy?.dailyAmount?.toLocaleString() || 1000}</span>
                            <span className="currency">{config?.economy?.currencySymbol || '🪙'}</span>
                        </div>
                    </div>

                    {/* Starting Balance Card */}
                    <div className="config-card">
                        <h3>Starting Balance</h3>
                        <p>Balance given to new users when they first interact with the bot.</p>
                        <div className="daily-info">
                            <span className="amount">{config?.economy?.startingBalance?.toLocaleString() || 500}</span>
                            <span className="currency">{config?.economy?.currencySymbol || '🪙'}</span>
                        </div>
                    </div>
                </div>
            </div>

            {/* Games Overview */}
            <div className="games-overview">
                <h2>Games Status</h2>
                <div className="games-grid">
                    {games.map(game => (
                        <div 
                            key={game.id}
                            className={`game-card ${game.config?.enabled ? 'enabled' : 'disabled'}`}
                        >
                            <div className="game-icon">{getGameIcon(game.id)}</div>
                            <div className="game-name">{game.name}</div>
                            <div className={`game-status ${game.config?.enabled ? 'on' : 'off'}`}>
                                {game.config?.enabled ? 'ON' : 'OFF'}
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}

/**
 * Get emoji icon for a game
 */
function getGameIcon(gameId) {
    const icons = {
        blackjack: '🃏',
        poker: '♠️',
        roulette: '🎡',
        slotmachine: '🎰',
        dice: '🎲',
        luckyspin: '🎯',
        doubleornothing: '💫',
        mines: '💣',
        russianroulette: '🔫',
        duel: '⚔️',
        chickenfight: '🐔'
    };
    return icons[gameId] || '🎮';
}

export default ServerDashboard;
