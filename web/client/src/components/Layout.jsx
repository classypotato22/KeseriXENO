import { Outlet, NavLink, useNavigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import './Layout.css'

function Layout() {
    const { user, logout } = useAuth()
    const navigate = useNavigate()

    const getAvatarUrl = () => {
        if (!user?.avatar) {
            return `https://cdn.discordapp.com/embed/avatars/${parseInt(user?.discordId || '0') % 5}.png`
        }
        return `https://cdn.discordapp.com/avatars/${user.discordId}/${user.avatar}.${user.avatar.startsWith('a_') ? 'gif' : 'png'}`
    }

    return (
        <div className="layout">
            <nav className="navbar">
                <div className="container navbar-content">
                    <div className="navbar-brand" onClick={() => navigate('/dashboard')}>
                        <span className="brand-icon">🎰</span>
                        <span className="brand-text">Casino Bot</span>
                    </div>

                    <div className="navbar-links">
                        <NavLink to="/dashboard" className={({ isActive }) => isActive ? 'nav-link active' : 'nav-link'}>
                            Dashboard
                        </NavLink>
                        <NavLink to="/leaderboard" className={({ isActive }) => isActive ? 'nav-link active' : 'nav-link'}>
                            Leaderboard
                        </NavLink>
                        <NavLink to="/manage" className={({ isActive }) => isActive ? 'nav-link active' : 'nav-link'}>
                            Manage Server
                        </NavLink>
                        {user?.isAdmin && (
                            <NavLink to="/admin" className={({ isActive }) => isActive ? 'nav-link active' : 'nav-link'}>
                                Admin
                            </NavLink>
                        )}
                    </div>

                    <div className="navbar-user">
                        <img src={getAvatarUrl()} alt="Avatar" className="avatar" />
                        <span className="username">{user?.globalName || user?.username}</span>
                        <button onClick={logout} className="btn-logout">
                            Logout
                        </button>
                    </div>
                </div>
            </nav>

            <main className="main-content">
                <div className="container">
                    <Outlet />
                </div>
            </main>

            <footer className="footer">
                <div className="container">
                    <p>Casino Bot Dashboard • Not affiliated with Discord</p>
                </div>
            </footer>
        </div>
    )
}

export default Layout
