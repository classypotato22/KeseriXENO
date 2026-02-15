import { useState } from 'react';
import AdminSidebar from '../components/AdminSidebar';
import ServerDashboard from './ServerDashboard';
import GameConfiguration from './GameConfiguration';
import ChannelManagement from './ChannelManagement';
import EconomyManagement from './EconomyManagement';
import ShopManagement from './ShopManagement';
import AuditLogs from './AuditLogs';
import UserBans from './UserBans';
import './AdminPanel.css';

/**
 * Main Admin Panel Container
 * Routes between different admin pages
 */
function AdminPanel() {
    const [currentPage, setCurrentPage] = useState('dashboard');
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

    // Render current page content
    const renderPage = () => {
        switch (currentPage) {
            case 'dashboard':
                return <ServerDashboard />;
            case 'economy':
                return <EconomyManagement />;
            case 'shop':
                return <ShopManagement />;
            case 'games':
                return <GameConfiguration />;
            case 'channels':
                return <ChannelManagement />;
            case 'bans':
                return <UserBans />;
            case 'audit':
                return <AuditLogs />;
            case 'roles':
                return <RolesPlaceholder />;
            case 'settings':
                return <SettingsPlaceholder />;
            default:
                return <ServerDashboard />;
        }
    };

    // Handle navigation
    const handleNavigate = (page) => {
        setCurrentPage(page);
        setMobileMenuOpen(false);
    };

    return (
            <div className="admin-panel">
                {/* Mobile Header */}
                <header className="mobile-header">
                    <button 
                        className="menu-toggle"
                        onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                    >
                        ☰
                    </button>
                    <span className="mobile-title">Casino Admin</span>
                </header>

                {/* Mobile Overlay */}
                {mobileMenuOpen && (
                    <div 
                        className="mobile-overlay"
                        onClick={() => setMobileMenuOpen(false)}
                    />
                )}

                {/* Sidebar */}
                <AdminSidebar 
                    currentPage={currentPage}
                    onNavigate={handleNavigate}
                    className={mobileMenuOpen ? 'show' : ''}
                />

                {/* Main Content */}
                <main className="admin-main">
                    {renderPage()}
                </main>
            </div>
    );
}

/**
 * Placeholder for Roles page (to be implemented)
 */
function RolesPlaceholder() {
    return (
        <div className="placeholder-page">
            <div className="placeholder-icon">👑</div>
            <h2>Role Management</h2>
            <p>Configure permission levels and trusted roles for your server.</p>
            <span className="coming-soon">Coming Soon</span>
        </div>
    );
}

/**
 * Placeholder for Settings page (to be implemented)
 */
function SettingsPlaceholder() {
    return (
        <div className="placeholder-page">
            <div className="placeholder-icon">⚙️</div>
            <h2>Server Settings</h2>
            <p>Advanced configuration options for your casino bot.</p>
            <span className="coming-soon">Coming Soon</span>
        </div>
    );
}

export default AdminPanel;
