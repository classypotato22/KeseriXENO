import { useState, useEffect } from 'react';
import { useGuildContext } from '../hooks/useGuildContext';
import './AdminSidebar.css';

/**
 * Admin Sidebar Component
 * Server selection and navigation
 */
function AdminSidebar({ currentPage, onNavigate }) {
    const { guilds, selectedGuild, setSelectedGuild, loading, fetchGuilds, getInviteUrl } = useGuildContext();
    const [isCollapsed, setIsCollapsed] = useState(false);

    // Fetch guilds on mount
    useEffect(() => {
        fetchGuilds();
    }, [fetchGuilds]);

    // Handle server click
    const handleServerClick = (guild) => {
        if (guild.botInGuild) {
            setSelectedGuild(guild);
        }
        // If bot not in guild, do nothing - user should use invite button
    };

    // Handle invite click
    const handleInviteClick = (e, guild) => {
        e.stopPropagation();
        const url = getInviteUrl(guild.id);
        if (url) {
            window.open(url, '_blank', 'width=500,height=800');
        }
    };

    // Navigation items
    const navItems = [
        { id: 'dashboard', label: 'Dashboard', icon: '📊' },
        { id: 'economy', label: 'Economy', icon: '💰' },
        { id: 'shop', label: 'Shop', icon: '🛒' },
        { id: 'games', label: 'Games', icon: '🎮' },
        { id: 'channels', label: 'Channels', icon: '📺' },
        { id: 'roles', label: 'Roles', icon: '👑' },
        { id: 'bans', label: 'User Bans', icon: '🚫' },
        { id: 'audit', label: 'Audit Logs', icon: '📋' },
        { id: 'settings', label: 'Settings', icon: '⚙️' }
    ];

    return (
        <aside className={`admin-sidebar ${isCollapsed ? 'collapsed' : ''}`}>
            {/* Toggle Button */}
            <button 
                className="collapse-toggle"
                onClick={() => setIsCollapsed(!isCollapsed)}
                title={isCollapsed ? 'Expand' : 'Collapse'}
            >
                {isCollapsed ? '→' : '←'}
            </button>

            {/* Header */}
            <div className="sidebar-header">
                <div className="logo">
                    <span className="logo-icon">🎰</span>
                    {!isCollapsed && <span className="logo-text">Casino Admin</span>}
                </div>
            </div>

            {/* Server Selector */}
            <div className="server-selector">
                {!isCollapsed && <h3>Servers</h3>}
                <div className="server-list">
                    {loading ? (
                        <div className="loading-servers">
                            <div className="spinner small"></div>
                        </div>
                    ) : guilds.length === 0 ? (
                        <div className="no-servers">
                            {!isCollapsed && <p>No servers available</p>}
                        </div>
                    ) : (
                        guilds.map(guild => (
                            <div
                                key={guild.id}
                                className={`server-item ${selectedGuild?.id === guild.id ? 'active' : ''} ${!guild.botInGuild ? 'locked' : ''}`}
                            >
                                <button
                                    className={`server-btn ${selectedGuild?.id === guild.id ? 'active' : ''} ${!guild.botInGuild ? 'locked' : ''}`}
                                    onClick={() => handleServerClick(guild)}
                                    title={guild.botInGuild ? guild.name : `${guild.name} - Bot not in server`}
                                    disabled={!guild.botInGuild}
                                >
                                    {guild.icon ? (
                                        <img 
                                            src={`https://cdn.discordapp.com/icons/${guild.id}/${guild.icon}.png?size=64`}
                                            alt={guild.name}
                                            className="server-icon"
                                        />
                                    ) : (
                                        <div className="server-icon-placeholder">
                                            {guild.name.charAt(0).toUpperCase()}
                                        </div>
                                    )}
                                    {!isCollapsed && (
                                        <span className="server-name">{guild.name}</span>
                                    )}
                                    {!guild.botInGuild && (
                                        <span className="lock-icon" title="Bot not in server">🔒</span>
                                    )}
                                </button>
                                {!guild.botInGuild && !isCollapsed && (
                                    <button
                                        className="invite-btn"
                                        onClick={(e) => handleInviteClick(e, guild)}
                                        title="Invite bot to this server"
                                    >
                                        + Invite Bot
                                    </button>
                                )}
                                {!guild.botInGuild && isCollapsed && (
                                    <button
                                        className="invite-btn-small"
                                        onClick={(e) => handleInviteClick(e, guild)}
                                        title="Invite bot to this server"
                                    >
                                        +
                                    </button>
                                )}
                            </div>
                        ))
                    )}
                </div>
            </div>

            {/* Navigation */}
            <nav className="sidebar-nav">
                {!isCollapsed && <h3>Navigation</h3>}
                <ul>
                    {navItems.map(item => (
                        <li key={item.id}>
                            <button
                                className={currentPage === item.id ? 'active' : ''}
                                onClick={() => onNavigate(item.id)}
                                disabled={!selectedGuild || !selectedGuild.botInGuild}
                                title={!selectedGuild ? 'Select a server first' : (!selectedGuild.botInGuild ? 'Invite bot to server first' : item.label)}
                            >
                                <span className="nav-icon">{item.icon}</span>
                                {!isCollapsed && <span className="nav-label">{item.label}</span>}
                            </button>
                        </li>
                    ))}
                </ul>
            </nav>

            {/* Footer */}
            <div className="sidebar-footer">
                {!isCollapsed && (
                    <>
                        <a href="/api/auth/logout" className="logout-btn">
                            🚪 Logout
                        </a>
                        <span className="version">v1.0.0</span>
                    </>
                )}
            </div>
        </aside>
    );
}

export default AdminSidebar;
