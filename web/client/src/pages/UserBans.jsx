import { useState } from 'react';
import { useGuildContext } from '../hooks/useGuildContext';
import { useBanManagement, useGuildConfig } from '../hooks/useGuildConfig';
import './UserBans.css';

/**
 * User Ban Management Panel
 * View, add, and remove user bans
 */
function UserBans() {
    const { selectedGuild } = useGuildContext();
    const { bans, loading, error, refresh, banUser, unbanUser } = useBanManagement(selectedGuild?.id);
    const { isReadOnly } = useGuildConfig(selectedGuild?.id);

    const [showBanModal, setShowBanModal] = useState(false);
    const [banForm, setBanForm] = useState({ userId: '', reason: '', duration: 0 });
    const [saving, setSaving] = useState(false);
    const [message, setMessage] = useState(null);
    const [searchTerm, setSearchTerm] = useState('');
    const [filter, setFilter] = useState('all'); // all, active, expired

    // Filter bans
    const filteredBans = bans.filter(ban => {
        // Filter by active/expired
        const isExpired = ban.expiresAt && new Date(ban.expiresAt) < new Date();
        if (filter === 'active' && isExpired) return false;
        if (filter === 'expired' && !isExpired) return false;
        
        // Filter by search
        if (searchTerm) {
            const term = searchTerm.toLowerCase();
            return (
                ban.userId?.toLowerCase().includes(term) ||
                ban.username?.toLowerCase().includes(term) ||
                ban.reason?.toLowerCase().includes(term)
            );
        }
        
        return true;
    });

    // Handle ban form submit
    const handleBan = async (e) => {
        e.preventDefault();
        
        if (!banForm.userId) {
            showMessage('error', 'User ID is required');
            return;
        }
        
        setSaving(true);
        const result = await banUser(banForm.userId, banForm.reason, banForm.duration);
        setSaving(false);
        
        if (result.success) {
            showMessage('success', 'User banned successfully');
            setShowBanModal(false);
            setBanForm({ userId: '', reason: '', duration: 0 });
        } else {
            showMessage('error', result.error);
        }
    };

    // Handle unban
    const handleUnban = async (userId) => {
        if (!confirm('Are you sure you want to unban this user?')) return;
        
        setSaving(true);
        const result = await unbanUser(userId);
        setSaving(false);
        
        if (result.success) {
            showMessage('success', 'User unbanned successfully');
        } else {
            showMessage('error', result.error);
        }
    };

    // Show message helper
    const showMessage = (type, text) => {
        setMessage({ type, text });
        setTimeout(() => setMessage(null), 3000);
    };

    // Format duration
    const formatDuration = (duration) => {
        if (!duration || duration === 0) return 'Permanent';
        
        const hours = Math.floor(duration / 3600);
        const days = Math.floor(hours / 24);
        
        if (days > 0) return `${days} day${days > 1 ? 's' : ''}`;
        if (hours > 0) return `${hours} hour${hours > 1 ? 's' : ''}`;
        return `${duration} seconds`;
    };

    // Format remaining time
    const formatRemaining = (expiresAt) => {
        if (!expiresAt) return 'Never';
        
        const remaining = new Date(expiresAt) - new Date();
        if (remaining <= 0) return 'Expired';
        
        const hours = Math.floor(remaining / 3600000);
        const days = Math.floor(hours / 24);
        
        if (days > 0) return `${days}d remaining`;
        if (hours > 0) return `${hours}h remaining`;
        return 'Less than 1h';
    };

    if (!selectedGuild) {
        return (
            <div className="bans-empty">
                <div className="empty-icon">🚫</div>
                <h2>Select a Server</h2>
                <p>Choose a server from the sidebar to manage user bans.</p>
            </div>
        );
    }

    return (
        <div className="user-bans">
            {/* Header */}
            <div className="bans-header">
                <div>
                    <h1>User Bans</h1>
                    <p>Manage banned users for this server</p>
                </div>
                {!isReadOnly && (
                    <button 
                        className="btn btn-danger"
                        onClick={() => setShowBanModal(true)}
                    >
                        🚫 Ban User
                    </button>
                )}
            </div>

            {message && (
                <div className={`bans-message ${message.type}`}>
                    {message.text}
                </div>
            )}

            {/* Stats */}
            <div className="bans-stats">
                <div className="stat">
                    <span className="stat-value">{bans.length}</span>
                    <span className="stat-label">Total Bans</span>
                </div>
                <div className="stat">
                    <span className="stat-value">
                        {bans.filter(b => !b.expiresAt || new Date(b.expiresAt) > new Date()).length}
                    </span>
                    <span className="stat-label">Active</span>
                </div>
                <div className="stat">
                    <span className="stat-value">
                        {bans.filter(b => !b.expiresAt).length}
                    </span>
                    <span className="stat-label">Permanent</span>
                </div>
            </div>

            {/* Toolbar */}
            <div className="bans-toolbar">
                <div className="search-box">
                    <span className="search-icon">🔍</span>
                    <input 
                        type="text"
                        placeholder="Search users..."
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
                        className={filter === 'active' ? 'active' : ''}
                        onClick={() => setFilter('active')}
                    >
                        Active
                    </button>
                    <button 
                        className={filter === 'expired' ? 'active' : ''}
                        onClick={() => setFilter('expired')}
                    >
                        Expired
                    </button>
                </div>
            </div>

            {/* Bans List */}
            <div className="bans-container">
                {loading ? (
                    <div className="bans-loading">
                        <div className="spinner"></div>
                        <p>Loading bans...</p>
                    </div>
                ) : error ? (
                    <div className="bans-error">
                        <div className="error-icon">⚠️</div>
                        <p>{error}</p>
                        <button onClick={refresh}>Retry</button>
                    </div>
                ) : filteredBans.length === 0 ? (
                    <div className="bans-empty-list">
                        <div className="empty-icon">✅</div>
                        <h3>No Bans Found</h3>
                        <p>{searchTerm ? 'Try adjusting your search.' : 'No users are currently banned.'}</p>
                    </div>
                ) : (
                    <div className="bans-list">
                        {filteredBans.map((ban, index) => {
                            const isExpired = ban.expiresAt && new Date(ban.expiresAt) < new Date();
                            
                            return (
                                <div 
                                    key={ban.userId || index}
                                    className={`ban-item ${isExpired ? 'expired' : ''}`}
                                >
                                    <div className="ban-user">
                                        {ban.avatar ? (
                                            <img 
                                                src={`https://cdn.discordapp.com/avatars/${ban.userId}/${ban.avatar}.png?size=64`}
                                                alt=""
                                                className="user-avatar"
                                            />
                                        ) : (
                                            <div className="user-avatar-placeholder">
                                                {ban.username?.charAt(0) || '?'}
                                            </div>
                                        )}
                                        <div className="user-info">
                                            <span className="username">
                                                {ban.username || 'Unknown User'}
                                            </span>
                                            <span className="user-id">{ban.userId}</span>
                                        </div>
                                    </div>
                                    
                                    <div className="ban-details">
                                        <div className="ban-reason">
                                            <label>Reason</label>
                                            <span>{ban.reason || 'No reason provided'}</span>
                                        </div>
                                        
                                        <div className="ban-duration">
                                            <label>Duration</label>
                                            <span>{formatDuration(ban.duration)}</span>
                                        </div>
                                        
                                        <div className="ban-expiry">
                                            <label>Expires</label>
                                            <span className={isExpired ? 'expired' : ''}>
                                                {formatRemaining(ban.expiresAt)}
                                            </span>
                                        </div>
                                    </div>
                                    
                                    <div className="ban-meta">
                                        <span className="ban-date">
                                            Banned {new Date(ban.bannedAt).toLocaleDateString()}
                                        </span>
                                        {ban.bannedBy && (
                                            <span className="banned-by">
                                                by {ban.bannedBy.name}
                                            </span>
                                        )}
                                    </div>
                                    
                                    {!isReadOnly && (
                                        <button 
                                            className="unban-btn"
                                            onClick={() => handleUnban(ban.userId)}
                                            disabled={saving}
                                        >
                                            Unban
                                        </button>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* Ban Modal */}
            {showBanModal && (
                <div className="ban-modal-overlay" onClick={() => setShowBanModal(false)}>
                    <div className="ban-modal" onClick={e => e.stopPropagation()}>
                        <div className="modal-header">
                            <h2>🚫 Ban User</h2>
                            <button className="close-btn" onClick={() => setShowBanModal(false)}>×</button>
                        </div>
                        
                        <form onSubmit={handleBan}>
                            <div className="modal-content">
                                <div className="form-group">
                                    <label>User ID *</label>
                                    <input 
                                        type="text"
                                        value={banForm.userId}
                                        onChange={(e) => setBanForm(prev => ({ ...prev, userId: e.target.value }))}
                                        placeholder="Enter Discord User ID"
                                        required
                                    />
                                    <p className="help-text">
                                        Right-click a user in Discord and select "Copy ID"
                                    </p>
                                </div>
                                
                                <div className="form-group">
                                    <label>Reason</label>
                                    <textarea 
                                        value={banForm.reason}
                                        onChange={(e) => setBanForm(prev => ({ ...prev, reason: e.target.value }))}
                                        placeholder="Enter ban reason..."
                                        rows={3}
                                    />
                                </div>
                                
                                <div className="form-group">
                                    <label>Duration</label>
                                    <select 
                                        value={banForm.duration}
                                        onChange={(e) => setBanForm(prev => ({ ...prev, duration: parseInt(e.target.value) }))}
                                    >
                                        <option value="0">Permanent</option>
                                        <option value="3600">1 Hour</option>
                                        <option value="21600">6 Hours</option>
                                        <option value="86400">1 Day</option>
                                        <option value="259200">3 Days</option>
                                        <option value="604800">1 Week</option>
                                        <option value="2592000">30 Days</option>
                                    </select>
                                </div>
                            </div>
                            
                            <div className="modal-footer">
                                <button 
                                    type="button"
                                    className="btn btn-secondary"
                                    onClick={() => setShowBanModal(false)}
                                >
                                    Cancel
                                </button>
                                <button 
                                    type="submit"
                                    className="btn btn-danger"
                                    disabled={saving}
                                >
                                    {saving ? 'Banning...' : 'Ban User'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}

export default UserBans;
