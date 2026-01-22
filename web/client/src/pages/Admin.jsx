import { useEffect, useState } from 'react'
import { useAuth } from '../hooks/useAuth'
import './Admin.css'

function Admin() {
    const { csrfToken } = useAuth()
    const [stats, setStats] = useState(null)
    const [users, setUsers] = useState([])
    const [servers, setServers] = useState([])
    const [loading, setLoading] = useState(true)
    const [activeTab, setActiveTab] = useState('overview')
    const [searchTerm, setSearchTerm] = useState('')

    useEffect(() => {
        fetchData()
    }, [])

    async function fetchData() {
        try {
            const [statsRes, usersRes, serversRes] = await Promise.all([
                fetch('/api/admin/stats'),
                fetch('/api/admin/users?limit=50'),
                fetch('/api/admin/servers')
            ])

            if (statsRes.ok) setStats(await statsRes.json())
            if (usersRes.ok) {
                const data = await usersRes.json()
                setUsers(data.users || [])
            }
            if (serversRes.ok) {
                const data = await serversRes.json()
                setServers(data.servers || [])
            }
        } catch (error) {
            console.error('Failed to fetch admin data:', error)
        } finally {
            setLoading(false)
        }
    }

    async function addBalance(userId) {
        const amount = prompt('Enter amount to add:')
        if (!amount || isNaN(amount)) return

        try {
            const res = await fetch('/api/admin/balance/add', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-CSRF-Token': csrfToken
                },
                body: JSON.stringify({ userId, amount: parseInt(amount) })
            })

            if (res.ok) {
                alert('Balance updated!')
                fetchData()
            } else {
                const data = await res.json()
                alert(`Error: ${data.error}`)
            }
        } catch (error) {
            alert('Failed to update balance')
        }
    }

    async function toggleGames(serverId, paused) {
        try {
            const res = await fetch(`/api/admin/server/${serverId}`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-CSRF-Token': csrfToken
                },
                body: JSON.stringify({ gamesPaused: !paused })
            })

            if (res.ok) {
                fetchData()
            }
        } catch (error) {
            console.error('Failed to toggle games:', error)
        }
    }

    const formatMoney = (amount) => {
        return new Intl.NumberFormat().format(amount || 0)
    }

    const filteredUsers = users.filter(u =>
        u.username?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        u.discordId?.includes(searchTerm)
    )

    if (loading) {
        return <div className="loading-container"><div className="spinner"></div></div>
    }

    return (
        <div className="admin-page">
            <header className="page-header">
                <h1>⚙️ Admin Panel</h1>
                <p>Manage users, servers, and bot settings</p>
            </header>

            <div className="admin-tabs">
                <button className={`tab ${activeTab === 'overview' ? 'active' : ''}`} onClick={() => setActiveTab('overview')}>
                    Overview
                </button>
                <button className={`tab ${activeTab === 'users' ? 'active' : ''}`} onClick={() => setActiveTab('users')}>
                    Users
                </button>
                <button className={`tab ${activeTab === 'servers' ? 'active' : ''}`} onClick={() => setActiveTab('servers')}>
                    Servers
                </button>
            </div>

            {activeTab === 'overview' && stats && (
                <section className="admin-section">
                    <div className="stats-grid">
                        <div className="card stat-card">
                            <div className="stat-value">{stats.totalUsers}</div>
                            <div className="stat-label">Total Users</div>
                        </div>
                        <div className="card stat-card">
                            <div className="stat-value">${formatMoney(stats.totalMoney)}</div>
                            <div className="stat-label">Total Economy</div>
                        </div>
                        <div className="card stat-card">
                            <div className="stat-value">{stats.transactionsLast24h}</div>
                            <div className="stat-label">Transactions (24h)</div>
                        </div>
                        <div className="card stat-card">
                            <div className="stat-value">{servers.length}</div>
                            <div className="stat-label">Connected Servers</div>
                        </div>
                    </div>
                </section>
            )}

            {activeTab === 'users' && (
                <section className="admin-section">
                    <div className="section-header">
                        <input
                            type="text"
                            placeholder="Search by username or ID..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="search-input"
                        />
                    </div>

                    <div className="card">
                        <div className="table-container">
                            <table>
                                <thead>
                                    <tr>
                                        <th>User</th>
                                        <th>Discord ID</th>
                                        <th>Cash</th>
                                        <th>Bank</th>
                                        <th>Total</th>
                                        <th>Actions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {filteredUsers.map(user => (
                                        <tr key={user.discordId}>
                                            <td>
                                                <div className="user-cell">
                                                    <img
                                                        src={user.avatar ? `https://cdn.discordapp.com/avatars/${user.discordId}/${user.avatar}.png?size=32` : `https://cdn.discordapp.com/embed/avatars/${parseInt(user.discordId) % 5}.png`}
                                                        alt=""
                                                        className="avatar"
                                                        style={{ width: 32, height: 32 }}
                                                    />
                                                    <span>{user.username}</span>
                                                    {user.isAdmin && <span className="badge badge-warning">Admin</span>}
                                                </div>
                                            </td>
                                            <td><code>{user.discordId}</code></td>
                                            <td>${formatMoney(user.cash)}</td>
                                            <td>${formatMoney(user.bank)}</td>
                                            <td><strong>${formatMoney(user.total)}</strong></td>
                                            <td>
                                                <button className="btn btn-primary btn-sm" onClick={() => addBalance(user.discordId)}>
                                                    Add $
                                                </button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </section>
            )}

            {activeTab === 'servers' && (
                <section className="admin-section">
                    <div className="servers-grid">
                        {servers.map(server => (
                            <div key={server.guildId} className="card server-card">
                                <h3>{server.guildName}</h3>
                                <p className="server-id">{server.guildId}</p>

                                <div className="server-settings">
                                    <div className="setting-row">
                                        <span>Min Bet:</span>
                                        <span>${server.minBet}</span>
                                    </div>
                                    <div className="setting-row">
                                        <span>Max Bet:</span>
                                        <span>{server.maxBet ? `$${server.maxBet}` : 'Unlimited'}</span>
                                    </div>
                                    <div className="setting-row">
                                        <span>Games:</span>
                                        <button
                                            className={`btn btn-sm ${server.gamesPaused ? 'btn-danger' : 'btn-primary'}`}
                                            onClick={() => toggleGames(server.guildId, server.gamesPaused)}
                                        >
                                            {server.gamesPaused ? 'Paused' : 'Active'}
                                        </button>
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                </section>
            )}
        </div>
    )
}

export default Admin
