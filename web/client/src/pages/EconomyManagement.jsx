import { useState, useEffect, useCallback } from 'react';
import { useGuildContext } from '../hooks/useGuildContext';
import { useAuth } from '../hooks/useAuth';
import './EconomyManagement.css';

/**
 * Economy Management Page
 * Configure all economy settings for the selected guild
 */
function EconomyManagement() {
    const { selectedGuild } = useGuildContext();
    const { csrfToken } = useAuth();
    
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState(null);
    const [success, setSuccess] = useState(null);
    const [activeTab, setActiveTab] = useState('general');
    
    // Economy config state
    const [config, setConfig] = useState({
        currencySymbol: '$',
        startBalance: 1000,
        welcomeBonus: 1000,
        dailyAmount: 500,
        maxBalance: { cash: null, bank: null },
        moneyAuditLog: { enabled: false, channelId: '' },
        roleIncome: [],
        commandCooldowns: {
            work: 3600000,
            slut: 1800000,
            crime: 7200000,
            rob: 10800000
        },
        fineAmounts: {
            rob: { min: 100, max: 500 },
            crime: { min: 200, max: 600 }
        },
        failRates: {
            rob: 65,
            crime: 50
        },
        chatMoney: {
            enabled: false,
            minAmount: 1,
            maxAmount: 10,
            cooldown: 60000,
            enabledChannels: [],
            disabledChannels: []
        },
        gameCooldowns: { maxUsages: 0, duration: 0 },
        slotMachineSymbols: [],
        cockfightWinChance: { start: 50, max: 85 },
        defaultMinBet: 10,
        defaultMaxBet: 1000000
    });
    
    // New role income form
    const [newRoleIncome, setNewRoleIncome] = useState({
        roleId: '',
        type: 'cash',
        amount: 100,
        interval: 3600000,
        channelId: '',
        message: ''
    });
    
    // New slot symbol form
    const [newSlotSymbol, setNewSlotSymbol] = useState({
        symbol: '',
        multiplier: 2
    });

    // Fetch economy config
    const fetchConfig = useCallback(async () => {
        if (!selectedGuild) return;
        
        setLoading(true);
        setError(null);
        
        try {
            const res = await fetch(`/api/guilds/${selectedGuild.id}/economy`);
            if (!res.ok) throw new Error('Failed to fetch economy config');
            
            const data = await res.json();
            setConfig(prev => ({ ...prev, ...data.economy }));
        } catch (err) {
            console.error('Fetch economy config error:', err);
            setError('Failed to load economy configuration');
        } finally {
            setLoading(false);
        }
    }, [selectedGuild]);

    useEffect(() => {
        fetchConfig();
    }, [fetchConfig]);

    // Save config changes
    const saveConfig = async (updates) => {
        if (!selectedGuild) return;
        
        setSaving(true);
        setError(null);
        setSuccess(null);
        
        try {
            const res = await fetch(`/api/guilds/${selectedGuild.id}/economy`, {
                method: 'PATCH',
                headers: {
                    'Content-Type': 'application/json',
                    'X-CSRF-Token': csrfToken
                },
                body: JSON.stringify(updates)
            });
            
            if (!res.ok) {
                const data = await res.json();
                throw new Error(data.error || 'Failed to save');
            }
            
            setSuccess('Settings saved successfully!');
            setTimeout(() => setSuccess(null), 3000);
        } catch (err) {
            console.error('Save config error:', err);
            setError(err.message);
        } finally {
            setSaving(false);
        }
    };

    // Update local state and optionally save
    const updateConfig = (path, value, autoSave = false) => {
        setConfig(prev => {
            const newConfig = { ...prev };
            const keys = path.split('.');
            let obj = newConfig;
            
            for (let i = 0; i < keys.length - 1; i++) {
                obj[keys[i]] = { ...obj[keys[i]] };
                obj = obj[keys[i]];
            }
            
            obj[keys[keys.length - 1]] = value;
            return newConfig;
        });
        
        if (autoSave) {
            // Build the update object from path
            const keys = path.split('.');
            if (keys.length === 1) {
                saveConfig({ [path]: value });
            } else {
                // For nested paths, send the whole parent object
                const parentKey = keys[0];
                setConfig(prev => {
                    saveConfig({ [parentKey]: prev[parentKey] });
                    return prev;
                });
            }
        }
    };

    // Add role income
    const addRoleIncome = async () => {
        if (!selectedGuild || !newRoleIncome.roleId) return;
        
        setSaving(true);
        try {
            const res = await fetch(`/api/guilds/${selectedGuild.id}/economy/role-income`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-CSRF-Token': csrfToken
                },
                body: JSON.stringify(newRoleIncome)
            });
            
            if (!res.ok) {
                const data = await res.json();
                throw new Error(data.error || 'Failed to add role income');
            }
            
            const data = await res.json();
            setConfig(prev => ({ ...prev, roleIncome: data.roleIncome }));
            setNewRoleIncome({
                roleId: '',
                type: 'cash',
                amount: 100,
                interval: 3600000,
                channelId: '',
                message: ''
            });
            setSuccess('Role income added!');
            setTimeout(() => setSuccess(null), 3000);
        } catch (err) {
            setError(err.message);
        } finally {
            setSaving(false);
        }
    };

    // Remove role income
    const removeRoleIncome = async (roleId) => {
        if (!selectedGuild) return;
        
        setSaving(true);
        try {
            const res = await fetch(`/api/guilds/${selectedGuild.id}/economy/role-income/${roleId}`, {
                method: 'DELETE',
                headers: { 'X-CSRF-Token': csrfToken }
            });
            
            if (!res.ok) throw new Error('Failed to remove role income');
            
            const data = await res.json();
            setConfig(prev => ({ ...prev, roleIncome: data.roleIncome }));
            setSuccess('Role income removed!');
            setTimeout(() => setSuccess(null), 3000);
        } catch (err) {
            setError(err.message);
        } finally {
            setSaving(false);
        }
    };

    // Add slot symbol
    const addSlotSymbol = async () => {
        if (!selectedGuild || !newSlotSymbol.symbol) return;
        
        setSaving(true);
        try {
            const res = await fetch(`/api/guilds/${selectedGuild.id}/economy/slot-symbol`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-CSRF-Token': csrfToken
                },
                body: JSON.stringify(newSlotSymbol)
            });
            
            if (!res.ok) {
                const data = await res.json();
                throw new Error(data.error || 'Failed to add symbol');
            }
            
            const data = await res.json();
            setConfig(prev => ({ ...prev, slotMachineSymbols: data.slotMachineSymbols }));
            setNewSlotSymbol({ symbol: '', multiplier: 2 });
            setSuccess('Slot symbol added!');
            setTimeout(() => setSuccess(null), 3000);
        } catch (err) {
            setError(err.message);
        } finally {
            setSaving(false);
        }
    };

    // Remove slot symbol
    const removeSlotSymbol = async (symbol) => {
        if (!selectedGuild) return;
        
        setSaving(true);
        try {
            const res = await fetch(`/api/guilds/${selectedGuild.id}/economy/slot-symbol/${encodeURIComponent(symbol)}`, {
                method: 'DELETE',
                headers: { 'X-CSRF-Token': csrfToken }
            });
            
            if (!res.ok) throw new Error('Failed to remove symbol');
            
            const data = await res.json();
            setConfig(prev => ({ ...prev, slotMachineSymbols: data.slotMachineSymbols }));
            setSuccess('Slot symbol removed!');
            setTimeout(() => setSuccess(null), 3000);
        } catch (err) {
            setError(err.message);
        } finally {
            setSaving(false);
        }
    };

    // Format milliseconds to readable time
    const formatDuration = (ms) => {
        if (ms >= 86400000) return `${ms / 86400000}d`;
        if (ms >= 3600000) return `${ms / 3600000}h`;
        if (ms >= 60000) return `${ms / 60000}m`;
        return `${ms / 1000}s`;
    };

    // Parse duration string to milliseconds
    const parseDuration = (str) => {
        const match = str.match(/^(\d+)(s|m|h|d)?$/);
        if (!match) return parseInt(str) || 0;
        
        const value = parseInt(match[1]);
        const unit = match[2] || 'ms';
        
        switch (unit) {
            case 's': return value * 1000;
            case 'm': return value * 60000;
            case 'h': return value * 3600000;
            case 'd': return value * 86400000;
            default: return value;
        }
    };

    if (!selectedGuild) {
        return (
            <div className="economy-management">
                <div className="no-server-selected">
                    <div className="icon">💰</div>
                    <h2>Select a Server</h2>
                    <p>Choose a server from the sidebar to manage economy settings</p>
                </div>
            </div>
        );
    }

    if (loading) {
        return (
            <div className="economy-management">
                <div className="loading-container">
                    <div className="spinner"></div>
                    <p>Loading economy settings...</p>
                </div>
            </div>
        );
    }

    return (
        <div className="economy-management">
            {/* Header */}
            <header className="page-header">
                <div className="header-content">
                    <h1>💰 Economy Management</h1>
                    <p>Configure currency, balances, rewards, and game settings</p>
                </div>
            </header>

            {/* Status Messages */}
            {error && (
                <div className="alert alert-error">
                    <span>⚠️ {error}</span>
                    <button onClick={() => setError(null)}>×</button>
                </div>
            )}
            {success && (
                <div className="alert alert-success">
                    <span>✅ {success}</span>
                </div>
            )}

            {/* Tab Navigation */}
            <div className="tab-nav">
                <button 
                    className={activeTab === 'general' ? 'active' : ''} 
                    onClick={() => setActiveTab('general')}
                >
                    ⚙️ General
                </button>
                <button 
                    className={activeTab === 'cooldowns' ? 'active' : ''} 
                    onClick={() => setActiveTab('cooldowns')}
                >
                    ⏱️ Cooldowns
                </button>
                <button 
                    className={activeTab === 'chatmoney' ? 'active' : ''} 
                    onClick={() => setActiveTab('chatmoney')}
                >
                    💬 Chat Money
                </button>
                <button 
                    className={activeTab === 'roleincome' ? 'active' : ''} 
                    onClick={() => setActiveTab('roleincome')}
                >
                    👑 Role Income
                </button>
                <button 
                    className={activeTab === 'games' ? 'active' : ''} 
                    onClick={() => setActiveTab('games')}
                >
                    🎰 Game Settings
                </button>
            </div>

            {/* Tab Content */}
            <div className="tab-content">
                {/* General Settings */}
                {activeTab === 'general' && (
                    <div className="settings-section">
                        <div className="card">
                            <h3>💵 Currency Settings</h3>
                            <div className="form-grid">
                                <div className="form-group">
                                    <label>Currency Symbol</label>
                                    <input
                                        type="text"
                                        value={config.currencySymbol}
                                        onChange={(e) => updateConfig('currencySymbol', e.target.value)}
                                        maxLength={10}
                                        placeholder="$"
                                    />
                                    <small>Symbol displayed before money amounts</small>
                                </div>
                                <div className="form-group">
                                    <label>Starting Balance</label>
                                    <input
                                        type="number"
                                        value={config.startBalance}
                                        onChange={(e) => updateConfig('startBalance', parseInt(e.target.value) || 0)}
                                        min={0}
                                    />
                                    <small>Initial balance for new users</small>
                                </div>
                                <div className="form-group">
                                    <label>Welcome Bonus</label>
                                    <input
                                        type="number"
                                        value={config.welcomeBonus}
                                        onChange={(e) => updateConfig('welcomeBonus', parseInt(e.target.value) || 0)}
                                        min={0}
                                    />
                                    <small>One-time bonus for new members</small>
                                </div>
                                <div className="form-group">
                                    <label>Daily Amount</label>
                                    <input
                                        type="number"
                                        value={config.dailyAmount}
                                        onChange={(e) => updateConfig('dailyAmount', parseInt(e.target.value) || 0)}
                                        min={0}
                                    />
                                    <small>Daily reward amount</small>
                                </div>
                            </div>
                        </div>

                        <div className="card">
                            <h3>📊 Balance Limits</h3>
                            <div className="form-grid">
                                <div className="form-group">
                                    <label>Max Cash Balance</label>
                                    <input
                                        type="number"
                                        value={config.maxBalance?.cash || ''}
                                        onChange={(e) => updateConfig('maxBalance.cash', e.target.value ? parseInt(e.target.value) : null)}
                                        placeholder="Unlimited"
                                        min={0}
                                    />
                                    <small>Leave empty for unlimited</small>
                                </div>
                                <div className="form-group">
                                    <label>Max Bank Balance</label>
                                    <input
                                        type="number"
                                        value={config.maxBalance?.bank || ''}
                                        onChange={(e) => updateConfig('maxBalance.bank', e.target.value ? parseInt(e.target.value) : null)}
                                        placeholder="Unlimited"
                                        min={0}
                                    />
                                    <small>Leave empty for unlimited</small>
                                </div>
                            </div>
                        </div>

                        <div className="card">
                            <h3>💸 Betting Limits</h3>
                            <div className="form-grid">
                                <div className="form-group">
                                    <label>Minimum Bet</label>
                                    <input
                                        type="number"
                                        value={config.defaultMinBet}
                                        onChange={(e) => updateConfig('defaultMinBet', parseInt(e.target.value) || 0)}
                                        min={0}
                                    />
                                </div>
                                <div className="form-group">
                                    <label>Maximum Bet</label>
                                    <input
                                        type="number"
                                        value={config.defaultMaxBet}
                                        onChange={(e) => updateConfig('defaultMaxBet', parseInt(e.target.value) || 0)}
                                        min={0}
                                    />
                                </div>
                            </div>
                        </div>

                        <div className="card">
                            <h3>📋 Audit Logging</h3>
                            <div className="form-grid">
                                <div className="form-group">
                                    <label className="toggle-label">
                                        <input
                                            type="checkbox"
                                            checked={config.moneyAuditLog?.enabled || false}
                                            onChange={(e) => updateConfig('moneyAuditLog.enabled', e.target.checked)}
                                        />
                                        <span>Enable Money Audit Log</span>
                                    </label>
                                    <small>Log all money transactions</small>
                                </div>
                                <div className="form-group">
                                    <label>Audit Channel ID</label>
                                    <input
                                        type="text"
                                        value={config.moneyAuditLog?.channelId || ''}
                                        onChange={(e) => updateConfig('moneyAuditLog.channelId', e.target.value)}
                                        placeholder="Channel ID"
                                        disabled={!config.moneyAuditLog?.enabled}
                                    />
                                </div>
                            </div>
                        </div>

                        <div className="form-actions">
                            <button 
                                className="btn btn-primary" 
                                onClick={() => saveConfig({
                                    currencySymbol: config.currencySymbol,
                                    startBalance: config.startBalance,
                                    welcomeBonus: config.welcomeBonus,
                                    dailyAmount: config.dailyAmount,
                                    maxBalance: config.maxBalance,
                                    defaultMinBet: config.defaultMinBet,
                                    defaultMaxBet: config.defaultMaxBet,
                                    moneyAuditLog: config.moneyAuditLog
                                })}
                                disabled={saving}
                            >
                                {saving ? 'Saving...' : '💾 Save General Settings'}
                            </button>
                        </div>
                    </div>
                )}

                {/* Cooldowns */}
                {activeTab === 'cooldowns' && (
                    <div className="settings-section">
                        <div className="card">
                            <h3>⏱️ Command Cooldowns</h3>
                            <p className="card-description">Set cooldown periods for economy commands (in milliseconds)</p>
                            <div className="form-grid">
                                <div className="form-group">
                                    <label>Work Cooldown</label>
                                    <div className="input-with-preview">
                                        <input
                                            type="number"
                                            value={config.commandCooldowns?.work || 3600000}
                                            onChange={(e) => updateConfig('commandCooldowns.work', parseInt(e.target.value) || 0)}
                                            min={0}
                                        />
                                        <span className="preview">{formatDuration(config.commandCooldowns?.work || 0)}</span>
                                    </div>
                                </div>
                                <div className="form-group">
                                    <label>Slut Cooldown</label>
                                    <div className="input-with-preview">
                                        <input
                                            type="number"
                                            value={config.commandCooldowns?.slut || 1800000}
                                            onChange={(e) => updateConfig('commandCooldowns.slut', parseInt(e.target.value) || 0)}
                                            min={0}
                                        />
                                        <span className="preview">{formatDuration(config.commandCooldowns?.slut || 0)}</span>
                                    </div>
                                </div>
                                <div className="form-group">
                                    <label>Crime Cooldown</label>
                                    <div className="input-with-preview">
                                        <input
                                            type="number"
                                            value={config.commandCooldowns?.crime || 7200000}
                                            onChange={(e) => updateConfig('commandCooldowns.crime', parseInt(e.target.value) || 0)}
                                            min={0}
                                        />
                                        <span className="preview">{formatDuration(config.commandCooldowns?.crime || 0)}</span>
                                    </div>
                                </div>
                                <div className="form-group">
                                    <label>Rob Cooldown</label>
                                    <div className="input-with-preview">
                                        <input
                                            type="number"
                                            value={config.commandCooldowns?.rob || 10800000}
                                            onChange={(e) => updateConfig('commandCooldowns.rob', parseInt(e.target.value) || 0)}
                                            min={0}
                                        />
                                        <span className="preview">{formatDuration(config.commandCooldowns?.rob || 0)}</span>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div className="card">
                            <h3>⚠️ Fail Rates</h3>
                            <p className="card-description">Percentage chance of failure for risky commands (0-100)</p>
                            <div className="form-grid">
                                <div className="form-group">
                                    <label>Rob Fail Rate: {config.failRates?.rob || 65}%</label>
                                    <input
                                        type="range"
                                        value={config.failRates?.rob || 65}
                                        onChange={(e) => updateConfig('failRates.rob', parseInt(e.target.value))}
                                        min={0}
                                        max={100}
                                    />
                                </div>
                                <div className="form-group">
                                    <label>Crime Fail Rate: {config.failRates?.crime || 50}%</label>
                                    <input
                                        type="range"
                                        value={config.failRates?.crime || 50}
                                        onChange={(e) => updateConfig('failRates.crime', parseInt(e.target.value))}
                                        min={0}
                                        max={100}
                                    />
                                </div>
                            </div>
                        </div>

                        <div className="card">
                            <h3>💸 Fine Amounts</h3>
                            <p className="card-description">Fine range when commands fail</p>
                            <div className="form-grid two-column">
                                <div className="form-group">
                                    <label>Rob Fine (Min)</label>
                                    <input
                                        type="number"
                                        value={config.fineAmounts?.rob?.min || 100}
                                        onChange={(e) => updateConfig('fineAmounts.rob.min', parseInt(e.target.value) || 0)}
                                        min={0}
                                    />
                                </div>
                                <div className="form-group">
                                    <label>Rob Fine (Max)</label>
                                    <input
                                        type="number"
                                        value={config.fineAmounts?.rob?.max || 500}
                                        onChange={(e) => updateConfig('fineAmounts.rob.max', parseInt(e.target.value) || 0)}
                                        min={0}
                                    />
                                </div>
                                <div className="form-group">
                                    <label>Crime Fine (Min)</label>
                                    <input
                                        type="number"
                                        value={config.fineAmounts?.crime?.min || 200}
                                        onChange={(e) => updateConfig('fineAmounts.crime.min', parseInt(e.target.value) || 0)}
                                        min={0}
                                    />
                                </div>
                                <div className="form-group">
                                    <label>Crime Fine (Max)</label>
                                    <input
                                        type="number"
                                        value={config.fineAmounts?.crime?.max || 600}
                                        onChange={(e) => updateConfig('fineAmounts.crime.max', parseInt(e.target.value) || 0)}
                                        min={0}
                                    />
                                </div>
                            </div>
                        </div>

                        <div className="form-actions">
                            <button 
                                className="btn btn-primary" 
                                onClick={() => saveConfig({
                                    commandCooldowns: config.commandCooldowns,
                                    failRates: config.failRates,
                                    fineAmounts: config.fineAmounts
                                })}
                                disabled={saving}
                            >
                                {saving ? 'Saving...' : '💾 Save Cooldowns & Fines'}
                            </button>
                        </div>
                    </div>
                )}

                {/* Chat Money */}
                {activeTab === 'chatmoney' && (
                    <div className="settings-section">
                        <div className="card">
                            <h3>💬 Chat Money Settings</h3>
                            <p className="card-description">Reward users for chatting in your server</p>
                            <div className="form-grid">
                                <div className="form-group full-width">
                                    <label className="toggle-label">
                                        <input
                                            type="checkbox"
                                            checked={config.chatMoney?.enabled || false}
                                            onChange={(e) => updateConfig('chatMoney.enabled', e.target.checked)}
                                        />
                                        <span>Enable Chat Money</span>
                                    </label>
                                </div>
                                <div className="form-group">
                                    <label>Min Amount</label>
                                    <input
                                        type="number"
                                        value={config.chatMoney?.minAmount || 1}
                                        onChange={(e) => updateConfig('chatMoney.minAmount', parseInt(e.target.value) || 1)}
                                        min={0}
                                        disabled={!config.chatMoney?.enabled}
                                    />
                                </div>
                                <div className="form-group">
                                    <label>Max Amount</label>
                                    <input
                                        type="number"
                                        value={config.chatMoney?.maxAmount || 10}
                                        onChange={(e) => updateConfig('chatMoney.maxAmount', parseInt(e.target.value) || 10)}
                                        min={0}
                                        disabled={!config.chatMoney?.enabled}
                                    />
                                </div>
                                <div className="form-group">
                                    <label>Cooldown (ms)</label>
                                    <div className="input-with-preview">
                                        <input
                                            type="number"
                                            value={config.chatMoney?.cooldown || 60000}
                                            onChange={(e) => updateConfig('chatMoney.cooldown', parseInt(e.target.value) || 60000)}
                                            min={1000}
                                            disabled={!config.chatMoney?.enabled}
                                        />
                                        <span className="preview">{formatDuration(config.chatMoney?.cooldown || 60000)}</span>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div className="form-actions">
                            <button 
                                className="btn btn-primary" 
                                onClick={() => saveConfig({ chatMoney: config.chatMoney })}
                                disabled={saving}
                            >
                                {saving ? 'Saving...' : '💾 Save Chat Money Settings'}
                            </button>
                        </div>
                    </div>
                )}

                {/* Role Income */}
                {activeTab === 'roleincome' && (
                    <div className="settings-section">
                        <div className="card">
                            <h3>👑 Active Role Income</h3>
                            {config.roleIncome?.length > 0 ? (
                                <div className="role-income-list">
                                    {config.roleIncome.map((ri, index) => (
                                        <div key={index} className="role-income-item">
                                            <div className="role-income-info">
                                                <span className="role-id">Role: {ri.roleId}</span>
                                                <span className="role-amount">{config.currencySymbol}{ri.amount} to {ri.type}</span>
                                                <span className="role-interval">every {formatDuration(ri.interval)}</span>
                                            </div>
                                            <button 
                                                className="btn btn-danger btn-sm"
                                                onClick={() => removeRoleIncome(ri.roleId)}
                                                disabled={saving}
                                            >
                                                🗑️ Remove
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <p className="no-items">No role income configured</p>
                            )}
                        </div>

                        <div className="card">
                            <h3>➕ Add Role Income</h3>
                            <div className="form-grid">
                                <div className="form-group">
                                    <label>Role ID</label>
                                    <input
                                        type="text"
                                        value={newRoleIncome.roleId}
                                        onChange={(e) => setNewRoleIncome(prev => ({ ...prev, roleId: e.target.value }))}
                                        placeholder="123456789012345678"
                                    />
                                </div>
                                <div className="form-group">
                                    <label>Type</label>
                                    <select
                                        value={newRoleIncome.type}
                                        onChange={(e) => setNewRoleIncome(prev => ({ ...prev, type: e.target.value }))}
                                    >
                                        <option value="cash">Cash</option>
                                        <option value="bank">Bank</option>
                                    </select>
                                </div>
                                <div className="form-group">
                                    <label>Amount</label>
                                    <input
                                        type="number"
                                        value={newRoleIncome.amount}
                                        onChange={(e) => setNewRoleIncome(prev => ({ ...prev, amount: parseInt(e.target.value) || 0 }))}
                                        min={1}
                                    />
                                </div>
                                <div className="form-group">
                                    <label>Interval (ms)</label>
                                    <div className="input-with-preview">
                                        <input
                                            type="number"
                                            value={newRoleIncome.interval}
                                            onChange={(e) => setNewRoleIncome(prev => ({ ...prev, interval: parseInt(e.target.value) || 60000 }))}
                                            min={60000}
                                        />
                                        <span className="preview">{formatDuration(newRoleIncome.interval)}</span>
                                    </div>
                                </div>
                                <div className="form-group">
                                    <label>Channel ID (optional)</label>
                                    <input
                                        type="text"
                                        value={newRoleIncome.channelId}
                                        onChange={(e) => setNewRoleIncome(prev => ({ ...prev, channelId: e.target.value }))}
                                        placeholder="Optional announcement channel"
                                    />
                                </div>
                                <div className="form-group">
                                    <label>Message (optional)</label>
                                    <input
                                        type="text"
                                        value={newRoleIncome.message}
                                        onChange={(e) => setNewRoleIncome(prev => ({ ...prev, message: e.target.value }))}
                                        placeholder="Custom payout message"
                                    />
                                </div>
                            </div>
                            <div className="form-actions">
                                <button 
                                    className="btn btn-primary"
                                    onClick={addRoleIncome}
                                    disabled={saving || !newRoleIncome.roleId}
                                >
                                    {saving ? 'Adding...' : '➕ Add Role Income'}
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {/* Game Settings */}
                {activeTab === 'games' && (
                    <div className="settings-section">
                        <div className="card">
                            <h3>🎰 Slot Machine Symbols</h3>
                            {config.slotMachineSymbols?.length > 0 ? (
                                <div className="slot-symbols-list">
                                    {config.slotMachineSymbols.map((s, index) => (
                                        <div key={index} className="slot-symbol-item">
                                            <span className="symbol">{s.symbol}</span>
                                            <span className="multiplier">×{s.multiplier}</span>
                                            <button 
                                                className="btn btn-danger btn-sm"
                                                onClick={() => removeSlotSymbol(s.symbol)}
                                                disabled={saving}
                                            >
                                                ×
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <p className="no-items">Using default slot symbols</p>
                            )}

                            <div className="add-symbol-form">
                                <input
                                    type="text"
                                    value={newSlotSymbol.symbol}
                                    onChange={(e) => setNewSlotSymbol(prev => ({ ...prev, symbol: e.target.value }))}
                                    placeholder="Symbol (emoji)"
                                    maxLength={10}
                                />
                                <input
                                    type="number"
                                    value={newSlotSymbol.multiplier}
                                    onChange={(e) => setNewSlotSymbol(prev => ({ ...prev, multiplier: parseFloat(e.target.value) || 2 }))}
                                    placeholder="Multiplier"
                                    min={0.1}
                                    step={0.1}
                                />
                                <button 
                                    className="btn btn-primary"
                                    onClick={addSlotSymbol}
                                    disabled={saving || !newSlotSymbol.symbol}
                                >
                                    Add
                                </button>
                            </div>
                        </div>

                        <div className="card">
                            <h3>🐓 Cockfight Win Chances</h3>
                            <div className="form-grid">
                                <div className="form-group">
                                    <label>Starting Win Chance: {config.cockfightWinChance?.start || 50}%</label>
                                    <input
                                        type="range"
                                        value={config.cockfightWinChance?.start || 50}
                                        onChange={(e) => updateConfig('cockfightWinChance.start', parseInt(e.target.value))}
                                        min={0}
                                        max={100}
                                    />
                                </div>
                                <div className="form-group">
                                    <label>Maximum Win Chance: {config.cockfightWinChance?.max || 85}%</label>
                                    <input
                                        type="range"
                                        value={config.cockfightWinChance?.max || 85}
                                        onChange={(e) => updateConfig('cockfightWinChance.max', parseInt(e.target.value))}
                                        min={0}
                                        max={100}
                                    />
                                </div>
                            </div>
                        </div>

                        <div className="card">
                            <h3>🎮 Game Cooldowns</h3>
                            <div className="form-grid">
                                <div className="form-group">
                                    <label>Max Game Usages</label>
                                    <input
                                        type="number"
                                        value={config.gameCooldowns?.maxUsages || 0}
                                        onChange={(e) => updateConfig('gameCooldowns.maxUsages', parseInt(e.target.value) || 0)}
                                        min={0}
                                    />
                                    <small>0 = unlimited</small>
                                </div>
                                <div className="form-group">
                                    <label>Reset Duration (ms)</label>
                                    <div className="input-with-preview">
                                        <input
                                            type="number"
                                            value={config.gameCooldowns?.duration || 0}
                                            onChange={(e) => updateConfig('gameCooldowns.duration', parseInt(e.target.value) || 0)}
                                            min={0}
                                        />
                                        <span className="preview">{formatDuration(config.gameCooldowns?.duration || 0)}</span>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div className="form-actions">
                            <button 
                                className="btn btn-primary" 
                                onClick={() => saveConfig({
                                    cockfightWinChance: config.cockfightWinChance,
                                    gameCooldowns: config.gameCooldowns
                                })}
                                disabled={saving}
                            >
                                {saving ? 'Saving...' : '💾 Save Game Settings'}
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}

export default EconomyManagement;
