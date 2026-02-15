import { useEffect, useState } from 'react'
import { useAuth } from '../hooks/useAuth'
import { useSocket } from '../hooks/useSocket'
import { useGuildContext } from '../hooks/useGuildContext'
import './Dashboard.css'

function Dashboard() {
    const { user } = useAuth()
    const { selectedGuild } = useGuildContext()
    const { balance: liveBalance, connected, refreshBalance } = useSocket()
    const [stats, setStats] = useState(null)
    const [history, setHistory] = useState([])
    const [loading, setLoading] = useState(true)

    useEffect(() => {
        if (selectedGuild?.id) {
            fetchData(selectedGuild.id)
            // Request live balance updates for this guild
            refreshBalance(selectedGuild.id)
        }
    }, [selectedGuild?.id])

    // When live balance updates come in with stats, update stats too
    useEffect(() => {
        if (liveBalance && liveBalance.wins) {
            setStats(prev => ({
                ...prev,
                ...liveBalance
            }))
        }
    }, [liveBalance])

    async function fetchData(guildId) {
        if (!guildId) return
        
        setLoading(true)
        try {
            const [statsRes, historyRes] = await Promise.all([
                fetch(`/api/user/stats/${guildId}`),
                fetch(`/api/user/history/${guildId}?limit=10`)
            ])

            if (statsRes.ok) {
                setStats(await statsRes.json())
            }

            if (historyRes.ok) {
                const data = await historyRes.json()
                setHistory(data.history || [])
            }
        } catch (error) {
            console.error('Failed to fetch data:', error)
        } finally {
            setLoading(false)
        }
    }

    const currentBalance = liveBalance || stats

    const formatMoney = (amount) => {
        return new Intl.NumberFormat().format(amount || 0)
    }

    const getAvatarUrl = () => {
        if (!user?.avatar) {
            return `https://cdn.discordapp.com/embed/avatars/${parseInt(user?.discordId || '0') % 5}.png`
        }
        return `https://cdn.discordapp.com/avatars/${user.discordId}/${user.avatar}.${user.avatar.startsWith('a_') ? 'gif' : 'png'}?size=128`
    }

    if (loading) {
        return (
            <div className="loading-container">
                <div className="spinner"></div>
            </div>
        )
    }

    return (
        <div className="dashboard">
            <header className="dashboard-header">
                <div className="user-info">
                    <img src={getAvatarUrl()} alt="Avatar" className="avatar avatar-lg" />
                    <div>
                        <h1>Welcome back, {user?.globalName || user?.username}!</h1>
                        <p className="connection-status">
                            {connected ? (
                                <span className="badge badge-success">● Live Updates</span>
                            ) : (
                                <span className="badge badge-warning">● Connecting...</span>
                            )}
                        </p>
                    </div>
                </div>
            </header>

            <section className="balance-section">
                <div className="stats-grid">
                    <div className="card stat-card balance-card">
                        <div className="stat-value cash">
                            ${formatMoney(currentBalance?.cash)}
                        </div>
                        <div className="stat-label">Cash</div>
                    </div>

                    <div className="card stat-card balance-card">
                        <div className="stat-value bank">
                            ${formatMoney(currentBalance?.bank)}
                        </div>
                        <div className="stat-label">Bank</div>
                    </div>

                    <div className="card stat-card balance-card total">
                        <div className="stat-value total-value">
                            ${formatMoney(currentBalance?.total || (currentBalance?.cash || 0) + (currentBalance?.bank || 0))}
                        </div>
                        <div className="stat-label">Total Balance</div>
                    </div>
                </div>
            </section>

            <section className="stats-section">
                <h2>Game Statistics</h2>
                <div className="stats-grid">
                    <div className="card stat-card">
                        <div className="stat-value">{stats?.totalGames || 0}</div>
                        <div className="stat-label">Games Played</div>
                    </div>
                    <div className="card stat-card">
                        <div className="stat-value wins">{stats?.winRate || 0}%</div>
                        <div className="stat-label">Win Rate</div>
                    </div>
                    <div className="card stat-card">
                        <div className="stat-value">${formatMoney(stats?.totalWagered)}</div>
                        <div className="stat-label">Total Wagered</div>
                    </div>
                    <div className="card stat-card">
                        <div className="stat-value profit" style={{ color: (stats?.netProfit || 0) >= 0 ? 'var(--accent-success)' : 'var(--accent-danger)' }}>
                            {(stats?.netProfit || 0) >= 0 ? '+' : ''}${formatMoney(stats?.netProfit)}
                        </div>
                        <div className="stat-label">Net Profit</div>
                    </div>
                </div>
            </section>

            <section className="wins-section">
                <h2>Wins by Game</h2>
                <div className="game-wins-grid">
                    {stats?.wins && Object.entries(stats.wins).map(([game, wins]) => (
                        <div key={game} className="game-win-item">
                            <span className="game-name">{game}</span>
                            <span className="game-wins">{wins}</span>
                        </div>
                    ))}
                </div>
            </section>

            {history.length > 0 && (
                <section className="history-section">
                    <h2>Recent Transactions</h2>
                    <div className="card">
                        <div className="table-container">
                            <table>
                                <thead>
                                    <tr>
                                        <th>Type</th>
                                        <th>Amount</th>
                                        <th>Game</th>
                                        <th>Time</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {history.map((tx, i) => (
                                        <tr key={i}>
                                            <td>
                                                <span className={`badge badge-${tx.type === 'win' ? 'success' : tx.type === 'loss' ? 'danger' : 'warning'}`}>
                                                    {tx.type}
                                                </span>
                                            </td>
                                            <td style={{ color: tx.type === 'win' ? 'var(--accent-success)' : tx.type === 'loss' ? 'var(--accent-danger)' : 'inherit' }}>
                                                {tx.type === 'win' ? '+' : tx.type === 'loss' ? '-' : ''}${formatMoney(tx.amount)}
                                            </td>
                                            <td>{tx.game || '-'}</td>
                                            <td>{new Date(tx.createdAt).toLocaleString()}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </section>
            )}
        </div>
    )
}

export default Dashboard
