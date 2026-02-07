import { useState, useMemo } from 'react';
import { useGuildContext } from '../hooks/useGuildContext';
import { useGameConfigs } from '../hooks/useGuildConfig';
import './GameConfiguration.css';

/**
 * Game Configuration Panel
 * Allows admins to configure individual game settings
 */
function GameConfiguration() {
    const { selectedGuild } = useGuildContext();
    const { games, loading, error, refresh, updateGame, toggleGame } = useGameConfigs(selectedGuild?.id);
    
    const [selectedGame, setSelectedGame] = useState(null);
    const [editedConfig, setEditedConfig] = useState({});
    const [saving, setSaving] = useState(false);
    const [saveMessage, setSaveMessage] = useState(null);
    const [filter, setFilter] = useState('all'); // all, enabled, disabled

    // Filter games
    const filteredGames = useMemo(() => {
        return games.filter(game => {
            if (filter === 'enabled') return game.config?.enabled;
            if (filter === 'disabled') return !game.config?.enabled;
            return true;
        });
    }, [games, filter]);

    // Select a game for editing
    const selectGame = (game) => {
        setSelectedGame(game);
        setEditedConfig(game.config || {});
        setSaveMessage(null);
    };

    // Handle config field change
    const handleChange = (field, value) => {
        setEditedConfig(prev => ({
            ...prev,
            [field]: value
        }));
    };

    // Handle nested config change (for limits)
    const handleNestedChange = (parent, field, value) => {
        setEditedConfig(prev => ({
            ...prev,
            [parent]: {
                ...prev[parent],
                [field]: value
            }
        }));
    };

    // Toggle game enabled status
    const handleToggle = async (game) => {
        setSaving(true);
        const result = await toggleGame(game.id, !game.config?.enabled);
        setSaving(false);
        
        if (result.success) {
            showMessage('success', `${game.name} ${game.config?.enabled ? 'disabled' : 'enabled'}`);
        } else {
            showMessage('error', result.error);
        }
    };

    // Save game configuration
    const saveConfig = async () => {
        if (!selectedGame) return;
        
        setSaving(true);
        const result = await updateGame(selectedGame.id, editedConfig);
        setSaving(false);
        
        if (result.success) {
            showMessage('success', 'Configuration saved successfully');
            setSelectedGame(prev => ({ ...prev, config: editedConfig }));
        } else {
            showMessage('error', result.error);
        }
    };

    // Reset to defaults
    const resetToDefaults = () => {
        if (!selectedGame) return;
        setEditedConfig(selectedGame.defaults || {});
        showMessage('info', 'Reset to defaults - click Save to apply');
    };

    // Show message helper
    const showMessage = (type, text) => {
        setSaveMessage({ type, text });
        setTimeout(() => setSaveMessage(null), 3000);
    };

    if (!selectedGuild) {
        return (
            <div className="game-config-empty">
                <div className="empty-icon">🎮</div>
                <h2>Select a Server</h2>
                <p>Choose a server from the sidebar to manage game configurations.</p>
            </div>
        );
    }

    if (loading) {
        return (
            <div className="game-config-loading">
                <div className="spinner"></div>
                <p>Loading games...</p>
            </div>
        );
    }

    if (error) {
        return (
            <div className="game-config-error">
                <div className="error-icon">⚠️</div>
                <h2>Error Loading Games</h2>
                <p>{error}</p>
                <button onClick={refresh} className="btn btn-primary">Retry</button>
            </div>
        );
    }

    return (
        <div className="game-configuration">
            {/* Header */}
            <div className="config-header">
                <h1>Game Configuration</h1>
                <div className="filter-tabs">
                    <button 
                        className={filter === 'all' ? 'active' : ''}
                        onClick={() => setFilter('all')}
                    >
                        All ({games.length})
                    </button>
                    <button 
                        className={filter === 'enabled' ? 'active' : ''}
                        onClick={() => setFilter('enabled')}
                    >
                        Enabled ({games.filter(g => g.config?.enabled).length})
                    </button>
                    <button 
                        className={filter === 'disabled' ? 'active' : ''}
                        onClick={() => setFilter('disabled')}
                    >
                        Disabled ({games.filter(g => !g.config?.enabled).length})
                    </button>
                </div>
            </div>

            {saveMessage && (
                <div className={`config-message ${saveMessage.type}`}>
                    {saveMessage.text}
                </div>
            )}

            <div className="config-layout">
                {/* Games List */}
                <div className="games-list">
                    {filteredGames.map(game => (
                        <div 
                            key={game.id}
                            className={`game-list-item ${selectedGame?.id === game.id ? 'selected' : ''} ${game.config?.enabled ? 'enabled' : 'disabled'}`}
                            onClick={() => selectGame(game)}
                        >
                            <div className="game-icon">{getGameIcon(game.id)}</div>
                            <div className="game-info">
                                <span className="game-name">{game.name}</span>
                                <span className="game-category">{game.category}</span>
                            </div>
                            <button 
                                className={`toggle-btn ${game.config?.enabled ? 'on' : 'off'}`}
                                onClick={(e) => { e.stopPropagation(); handleToggle(game); }}
                                disabled={saving}
                            >
                                {game.config?.enabled ? 'ON' : 'OFF'}
                            </button>
                        </div>
                    ))}
                </div>

                {/* Config Editor */}
                <div className="config-editor">
                    {selectedGame ? (
                        <>
                            <div className="editor-header">
                                <div className="game-title">
                                    <span className="icon">{getGameIcon(selectedGame.id)}</span>
                                    <div>
                                        <h2>{selectedGame.name}</h2>
                                        <p>{selectedGame.description}</p>
                                    </div>
                                </div>
                                <div className="editor-actions">
                                    <button 
                                        className="btn btn-secondary"
                                        onClick={resetToDefaults}
                                        disabled={saving}
                                    >
                                        Reset Defaults
                                    </button>
                                    <button 
                                        className="btn btn-primary"
                                        onClick={saveConfig}
                                        disabled={saving}
                                    >
                                        {saving ? 'Saving...' : 'Save Changes'}
                                    </button>
                                </div>
                            </div>

                            <div className="config-form">
                                {/* Status Section */}
                                <div className="form-section">
                                    <h3>Status</h3>
                                    <div className="form-group">
                                        <label className="toggle-label">
                                            <span>Enabled</span>
                                            <input 
                                                type="checkbox"
                                                checked={editedConfig.enabled ?? true}
                                                onChange={(e) => handleChange('enabled', e.target.checked)}
                                            />
                                            <span className="toggle-switch"></span>
                                        </label>
                                    </div>
                                </div>

                                {/* Bet Limits Section */}
                                <div className="form-section">
                                    <h3>Bet Limits</h3>
                                    <div className="form-row">
                                        <div className="form-group">
                                            <label>Minimum Bet</label>
                                            <input 
                                                type="number"
                                                value={editedConfig.limits?.minBet ?? ''}
                                                onChange={(e) => handleNestedChange('limits', 'minBet', parseInt(e.target.value) || 0)}
                                                placeholder="Use default"
                                                min="0"
                                            />
                                        </div>
                                        <div className="form-group">
                                            <label>Maximum Bet</label>
                                            <input 
                                                type="number"
                                                value={editedConfig.limits?.maxBet ?? ''}
                                                onChange={(e) => handleNestedChange('limits', 'maxBet', parseInt(e.target.value) || 0)}
                                                placeholder="Use default"
                                                min="0"
                                            />
                                        </div>
                                    </div>
                                </div>

                                {/* Cooldown Section */}
                                <div className="form-section">
                                    <h3>Cooldowns</h3>
                                    <div className="form-row">
                                        <div className="form-group">
                                            <label>Cooldown (seconds)</label>
                                            <input 
                                                type="number"
                                                value={editedConfig.cooldown ?? ''}
                                                onChange={(e) => handleChange('cooldown', parseInt(e.target.value) || 0)}
                                                placeholder="0 (no cooldown)"
                                                min="0"
                                            />
                                        </div>
                                        <div className="form-group">
                                            <label>Timeout (seconds)</label>
                                            <input 
                                                type="number"
                                                value={editedConfig.timeout ?? ''}
                                                onChange={(e) => handleChange('timeout', parseInt(e.target.value) || 0)}
                                                placeholder="Default timeout"
                                                min="0"
                                            />
                                        </div>
                                    </div>
                                </div>

                                {/* Multiplier Section */}
                                <div className="form-section">
                                    <h3>Payouts</h3>
                                    <div className="form-row">
                                        <div className="form-group">
                                            <label>Win Multiplier</label>
                                            <input 
                                                type="number"
                                                value={editedConfig.multiplier ?? ''}
                                                onChange={(e) => handleChange('multiplier', parseFloat(e.target.value) || 1)}
                                                placeholder="1.0"
                                                min="0"
                                                step="0.1"
                                            />
                                        </div>
                                        <div className="form-group">
                                            <label>Max Win Per Game</label>
                                            <input 
                                                type="number"
                                                value={editedConfig.limits?.maxWin ?? ''}
                                                onChange={(e) => handleNestedChange('limits', 'maxWin', parseInt(e.target.value) || 0)}
                                                placeholder="Unlimited"
                                                min="0"
                                            />
                                        </div>
                                    </div>
                                </div>

                                {/* Restrictions Section */}
                                <div className="form-section">
                                    <h3>Restrictions</h3>
                                    <div className="form-group">
                                        <label className="toggle-label">
                                            <span>Allow in DMs</span>
                                            <input 
                                                type="checkbox"
                                                checked={editedConfig.allowDMs ?? false}
                                                onChange={(e) => handleChange('allowDMs', e.target.checked)}
                                            />
                                            <span className="toggle-switch"></span>
                                        </label>
                                    </div>
                                    <div className="form-group">
                                        <label className="toggle-label">
                                            <span>Require NSFW Channel</span>
                                            <input 
                                                type="checkbox"
                                                checked={editedConfig.requireNSFW ?? false}
                                                onChange={(e) => handleChange('requireNSFW', e.target.checked)}
                                            />
                                            <span className="toggle-switch"></span>
                                        </label>
                                    </div>
                                </div>

                                {/* Game-Specific Settings */}
                                {renderGameSpecificSettings(selectedGame, editedConfig, handleChange, handleNestedChange)}
                            </div>
                        </>
                    ) : (
                        <div className="editor-empty">
                            <div className="empty-icon">🎯</div>
                            <h2>Select a Game</h2>
                            <p>Choose a game from the list to edit its configuration.</p>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

/**
 * Render game-specific settings based on game type
 */
function renderGameSpecificSettings(game, config, handleChange, handleNestedChange) {
    switch (game.id) {
        case 'blackjack':
            return (
                <div className="form-section">
                    <h3>Blackjack Settings</h3>
                    <div className="form-row">
                        <div className="form-group">
                            <label>Number of Decks</label>
                            <input 
                                type="number"
                                value={config.decks ?? 6}
                                onChange={(e) => handleChange('decks', parseInt(e.target.value) || 6)}
                                min="1"
                                max="8"
                            />
                        </div>
                        <div className="form-group">
                            <label>Blackjack Payout</label>
                            <select 
                                value={config.blackjackPayout ?? '3:2'}
                                onChange={(e) => handleChange('blackjackPayout', e.target.value)}
                            >
                                <option value="3:2">3:2</option>
                                <option value="6:5">6:5</option>
                            </select>
                        </div>
                    </div>
                    <div className="form-group">
                        <label className="toggle-label">
                            <span>Allow Insurance</span>
                            <input 
                                type="checkbox"
                                checked={config.allowInsurance ?? true}
                                onChange={(e) => handleChange('allowInsurance', e.target.checked)}
                            />
                            <span className="toggle-switch"></span>
                        </label>
                    </div>
                    <div className="form-group">
                        <label className="toggle-label">
                            <span>Allow Double Down</span>
                            <input 
                                type="checkbox"
                                checked={config.allowDoubleDown ?? true}
                                onChange={(e) => handleChange('allowDoubleDown', e.target.checked)}
                            />
                            <span className="toggle-switch"></span>
                        </label>
                    </div>
                    <div className="form-group">
                        <label className="toggle-label">
                            <span>Allow Split</span>
                            <input 
                                type="checkbox"
                                checked={config.allowSplit ?? true}
                                onChange={(e) => handleChange('allowSplit', e.target.checked)}
                            />
                            <span className="toggle-switch"></span>
                        </label>
                    </div>
                </div>
            );

        case 'roulette':
            return (
                <div className="form-section">
                    <h3>Roulette Settings</h3>
                    <div className="form-group">
                        <label>Table Type</label>
                        <select 
                            value={config.tableType ?? 'european'}
                            onChange={(e) => handleChange('tableType', e.target.value)}
                        >
                            <option value="european">European (Single Zero)</option>
                            <option value="american">American (Double Zero)</option>
                        </select>
                    </div>
                    <div className="form-group">
                        <label>Maximum Bets Per Spin</label>
                        <input 
                            type="number"
                            value={config.maxBetsPerSpin ?? 5}
                            onChange={(e) => handleChange('maxBetsPerSpin', parseInt(e.target.value) || 5)}
                            min="1"
                            max="20"
                        />
                    </div>
                </div>
            );

        case 'slotmachine':
            return (
                <div className="form-section">
                    <h3>Slot Machine Settings</h3>
                    <div className="form-row">
                        <div className="form-group">
                            <label>RTP (Return to Player %)</label>
                            <input 
                                type="number"
                                value={config.rtp ?? 95}
                                onChange={(e) => handleChange('rtp', parseFloat(e.target.value) || 95)}
                                min="80"
                                max="99"
                                step="0.5"
                            />
                        </div>
                        <div className="form-group">
                            <label>Jackpot Multiplier</label>
                            <input 
                                type="number"
                                value={config.jackpotMultiplier ?? 100}
                                onChange={(e) => handleChange('jackpotMultiplier', parseInt(e.target.value) || 100)}
                                min="10"
                            />
                        </div>
                    </div>
                </div>
            );

        case 'mines':
            return (
                <div className="form-section">
                    <h3>Mines Settings</h3>
                    <div className="form-row">
                        <div className="form-group">
                            <label>Grid Size</label>
                            <select 
                                value={config.gridSize ?? '5x5'}
                                onChange={(e) => handleChange('gridSize', e.target.value)}
                            >
                                <option value="3x3">3x3 (9 tiles)</option>
                                <option value="5x5">5x5 (25 tiles)</option>
                                <option value="7x7">7x7 (49 tiles)</option>
                            </select>
                        </div>
                        <div className="form-group">
                            <label>Min Mines</label>
                            <input 
                                type="number"
                                value={config.minMines ?? 1}
                                onChange={(e) => handleChange('minMines', parseInt(e.target.value) || 1)}
                                min="1"
                            />
                        </div>
                        <div className="form-group">
                            <label>Max Mines</label>
                            <input 
                                type="number"
                                value={config.maxMines ?? 24}
                                onChange={(e) => handleChange('maxMines', parseInt(e.target.value) || 24)}
                                min="1"
                            />
                        </div>
                    </div>
                </div>
            );

        case 'duel':
        case 'chickenfight':
            return (
                <div className="form-section">
                    <h3>PvP Settings</h3>
                    <div className="form-row">
                        <div className="form-group">
                            <label>Accept Timeout (seconds)</label>
                            <input 
                                type="number"
                                value={config.acceptTimeout ?? 60}
                                onChange={(e) => handleChange('acceptTimeout', parseInt(e.target.value) || 60)}
                                min="10"
                                max="300"
                            />
                        </div>
                        <div className="form-group">
                            <label>House Fee (%)</label>
                            <input 
                                type="number"
                                value={config.houseFee ?? 5}
                                onChange={(e) => handleChange('houseFee', parseFloat(e.target.value) || 0)}
                                min="0"
                                max="20"
                                step="0.5"
                            />
                        </div>
                    </div>
                </div>
            );

        default:
            return null;
    }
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

export default GameConfiguration;
