import { useState, useMemo } from 'react';
import { useGuildContext } from '../hooks/useGuildContext';
import { useAuditLogs } from '../hooks/useGuildConfig';
import './AuditLogs.css';

/**
 * Audit Logs Viewer
 * View and filter server audit logs
 */
function AuditLogs() {
    const { selectedGuild } = useGuildContext();
    const { logs, total, loading, error, filters, refresh, loadMore, applyFilters } = useAuditLogs(selectedGuild?.id);

    const [selectedCategory, setSelectedCategory] = useState('');
    const [searchTerm, setSearchTerm] = useState('');
    const [selectedLog, setSelectedLog] = useState(null);

    // Available categories
    const categories = [
        { value: '', label: 'All Categories' },
        { value: 'config', label: 'Configuration', icon: '⚙️' },
        { value: 'permission', label: 'Permissions', icon: '🔐' },
        { value: 'economy', label: 'Economy', icon: '💰' },
        { value: 'game', label: 'Games', icon: '🎮' },
        { value: 'channel', label: 'Channels', icon: '📺' },
        { value: 'moderation', label: 'Moderation', icon: '🛡️' }
    ];

    // Handle category filter
    const handleCategoryChange = (category) => {
        setSelectedCategory(category);
        applyFilters({ category: category || undefined });
    };

    // Filter logs by search term locally
    const filteredLogs = useMemo(() => {
        if (!searchTerm) return logs;
        
        const term = searchTerm.toLowerCase();
        return logs.filter(log => 
            log.action.toLowerCase().includes(term) ||
            log.target?.toLowerCase().includes(term) ||
            log.details?.toLowerCase().includes(term) ||
            log.performedBy?.name?.toLowerCase().includes(term)
        );
    }, [logs, searchTerm]);

    // Format timestamp
    const formatTime = (timestamp) => {
        const date = new Date(timestamp);
        const now = new Date();
        const diff = now - date;
        
        if (diff < 60000) return 'Just now';
        if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
        if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`;
        if (diff < 604800000) return `${Math.floor(diff / 86400000)}d ago`;
        
        return date.toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined
        });
    };

    // Get icon for category
    const getCategoryIcon = (category) => {
        const cat = categories.find(c => c.value === category);
        return cat?.icon || '📋';
    };

    // Get action color
    const getActionColor = (action) => {
        if (action.includes('enable') || action.includes('add') || action.includes('create')) {
            return 'success';
        }
        if (action.includes('disable') || action.includes('remove') || action.includes('delete') || action.includes('ban')) {
            return 'danger';
        }
        if (action.includes('update') || action.includes('change') || action.includes('modify')) {
            return 'warning';
        }
        return 'default';
    };

    if (!selectedGuild) {
        return (
            <div className="audit-empty">
                <div className="empty-icon">📋</div>
                <h2>Select a Server</h2>
                <p>Choose a server from the sidebar to view audit logs.</p>
            </div>
        );
    }

    return (
        <div className="audit-logs">
            {/* Header */}
            <div className="audit-header">
                <div>
                    <h1>Audit Logs</h1>
                    <p>Track all configuration changes and admin actions</p>
                </div>
                <button className="btn btn-secondary" onClick={refresh} disabled={loading}>
                    {loading ? 'Refreshing...' : '🔄 Refresh'}
                </button>
            </div>

            {/* Filters */}
            <div className="audit-filters">
                <div className="search-box">
                    <span className="search-icon">🔍</span>
                    <input 
                        type="text"
                        placeholder="Search logs..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                    />
                </div>
                
                <div className="category-filter">
                    {categories.map(cat => (
                        <button 
                            key={cat.value}
                            className={selectedCategory === cat.value ? 'active' : ''}
                            onClick={() => handleCategoryChange(cat.value)}
                        >
                            {cat.icon && <span>{cat.icon}</span>}
                            {cat.label}
                        </button>
                    ))}
                </div>
            </div>

            {/* Stats Bar */}
            <div className="audit-stats">
                <span>Showing {filteredLogs.length} of {total} logs</span>
            </div>

            {/* Logs List */}
            <div className="logs-container">
                {loading && logs.length === 0 ? (
                    <div className="logs-loading">
                        <div className="spinner"></div>
                        <p>Loading audit logs...</p>
                    </div>
                ) : error ? (
                    <div className="logs-error">
                        <div className="error-icon">⚠️</div>
                        <p>{error}</p>
                        <button onClick={refresh}>Retry</button>
                    </div>
                ) : filteredLogs.length === 0 ? (
                    <div className="logs-empty">
                        <div className="empty-icon">📭</div>
                        <h3>No Logs Found</h3>
                        <p>{searchTerm ? 'Try adjusting your search or filters.' : 'No audit logs recorded yet.'}</p>
                    </div>
                ) : (
                    <>
                        <div className="logs-list">
                            {filteredLogs.map((log, index) => (
                                <div 
                                    key={log._id || index}
                                    className={`log-item ${selectedLog?._id === log._id ? 'selected' : ''}`}
                                    onClick={() => setSelectedLog(log)}
                                >
                                    <div className="log-icon">
                                        {getCategoryIcon(log.category)}
                                    </div>
                                    
                                    <div className="log-content">
                                        <div className="log-header">
                                            <span className={`log-action ${getActionColor(log.action)}`}>
                                                {log.action}
                                            </span>
                                            <span className="log-time">{formatTime(log.timestamp)}</span>
                                        </div>
                                        
                                        {log.target && (
                                            <div className="log-target">
                                                Target: <strong>{log.target}</strong>
                                            </div>
                                        )}
                                        
                                        <div className="log-performer">
                                            {log.performedBy?.avatar ? (
                                                <img 
                                                    src={`https://cdn.discordapp.com/avatars/${log.performedBy.id}/${log.performedBy.avatar}.png?size=32`}
                                                    alt=""
                                                    className="performer-avatar"
                                                />
                                            ) : (
                                                <div className="performer-avatar-placeholder">
                                                    {log.performedBy?.name?.charAt(0) || '?'}
                                                </div>
                                            )}
                                            <span>{log.performedBy?.name || 'Unknown'}</span>
                                            {log.source && (
                                                <span className="log-source">via {log.source}</span>
                                            )}
                                        </div>
                                    </div>
                                    
                                    <div className="log-category-badge">
                                        {log.category}
                                    </div>
                                </div>
                            ))}
                        </div>
                        
                        {filteredLogs.length < total && (
                            <div className="load-more">
                                <button 
                                    onClick={loadMore}
                                    disabled={loading}
                                    className="btn btn-secondary"
                                >
                                    {loading ? 'Loading...' : 'Load More'}
                                </button>
                            </div>
                        )}
                    </>
                )}
            </div>

            {/* Log Detail Modal */}
            {selectedLog && (
                <div className="log-modal-overlay" onClick={() => setSelectedLog(null)}>
                    <div className="log-modal" onClick={e => e.stopPropagation()}>
                        <div className="modal-header">
                            <h2>Log Details</h2>
                            <button className="close-btn" onClick={() => setSelectedLog(null)}>×</button>
                        </div>
                        
                        <div className="modal-content">
                            <div className="detail-row">
                                <label>Action</label>
                                <span className={`log-action ${getActionColor(selectedLog.action)}`}>
                                    {selectedLog.action}
                                </span>
                            </div>
                            
                            <div className="detail-row">
                                <label>Category</label>
                                <span>{getCategoryIcon(selectedLog.category)} {selectedLog.category}</span>
                            </div>
                            
                            <div className="detail-row">
                                <label>Timestamp</label>
                                <span>{new Date(selectedLog.timestamp).toLocaleString()}</span>
                            </div>
                            
                            {selectedLog.target && (
                                <div className="detail-row">
                                    <label>Target</label>
                                    <span>{selectedLog.target}</span>
                                </div>
                            )}
                            
                            <div className="detail-row">
                                <label>Performed By</label>
                                <div className="performer-detail">
                                    {selectedLog.performedBy?.avatar ? (
                                        <img 
                                            src={`https://cdn.discordapp.com/avatars/${selectedLog.performedBy.id}/${selectedLog.performedBy.avatar}.png?size=64`}
                                            alt=""
                                        />
                                    ) : (
                                        <div className="avatar-placeholder">
                                            {selectedLog.performedBy?.name?.charAt(0) || '?'}
                                        </div>
                                    )}
                                    <div>
                                        <strong>{selectedLog.performedBy?.name || 'Unknown'}</strong>
                                        <span>ID: {selectedLog.performedBy?.id || 'N/A'}</span>
                                    </div>
                                </div>
                            </div>
                            
                            {selectedLog.source && (
                                <div className="detail-row">
                                    <label>Source</label>
                                    <span>{selectedLog.source}</span>
                                </div>
                            )}
                            
                            {selectedLog.details && (
                                <div className="detail-row full-width">
                                    <label>Details</label>
                                    <pre className="log-details">{JSON.stringify(selectedLog.details, null, 2)}</pre>
                                </div>
                            )}
                            
                            {(selectedLog.oldValue !== undefined || selectedLog.newValue !== undefined) && (
                                <div className="detail-row full-width">
                                    <label>Changes</label>
                                    <div className="changes-diff">
                                        {selectedLog.oldValue !== undefined && (
                                            <div className="old-value">
                                                <span className="diff-label">Before:</span>
                                                <pre>{JSON.stringify(selectedLog.oldValue, null, 2)}</pre>
                                            </div>
                                        )}
                                        {selectedLog.newValue !== undefined && (
                                            <div className="new-value">
                                                <span className="diff-label">After:</span>
                                                <pre>{JSON.stringify(selectedLog.newValue, null, 2)}</pre>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

export default AuditLogs;
