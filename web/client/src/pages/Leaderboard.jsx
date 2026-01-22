import { useEffect, useState } from 'react'
import { useSocket } from '../hooks/useSocket'
import './Leaderboard.css'

function Leaderboard() {
    const { subscribeToLeaderboard, unsubscribeFromLeaderboard } = useSocket()
    const [leaderboard, setLeaderboard] = useState([])
    const [type, setType] = useState('total')
    const [loading, setLoading] = useState(true)

    useEffect(() => {
        subscribeToLeaderboard()
        return () => unsubscribeFromLeaderboard()
    }, [])

    useEffect(() => {
        fetchLeaderboard()
    }, [type])

    async function fetchLeaderboard() {
        setLoading(true)
        try {
            const res = await fetch(`/api/leaderboard?type=${type}&limit=25`)
            if (res.ok) {
                const data = await res.json()
                setLeaderboard(data.leaderboard || [])
            }
        } catch (error) {
            console.error('Failed to fetch leaderboard:', error)
        } finally {
            setLoading(false)
        }
    }

    const formatMoney = (amount) => {
        return new Intl.NumberFormat().format(amount || 0)
    }

    const getAvatarUrl = (user) => {
        if (!user?.avatar) {
            return `https://cdn.discordapp.com/embed/avatars/${parseInt(user?.discordId || '0') % 5}.png`
        }
        return `https://cdn.discordapp.com/avatars/${user.discordId}/${user.avatar}.${user.avatar.startsWith('a_') ? 'gif' : 'png'}?size=64`
    }

    const getRankClass = (rank) => {
        if (rank === 1) return 'rank-gold'
        if (rank === 2) return 'rank-silver'
        if (rank === 3) return 'rank-bronze'
        return ''
    }

    const getRankEmoji = (rank) => {
        if (rank === 1) return '🥇'
        if (rank === 2) return '🥈'
        if (rank === 3) return '🥉'
        return `#${rank}`
    }

    return (
        <div className="leaderboard-page">
            <header className="page-header">
                <h1>🏆 Leaderboard</h1>
                <p>Top players ranked by total balance</p>
            </header>

            <div className="leaderboard-filters">
                <button
                    className={`filter-btn ${type === 'total' ? 'active' : ''}`}
                    onClick={() => setType('total')}
                >
                    Total Balance
                </button>
                <button
                    className={`filter-btn ${type === 'cash' ? 'active' : ''}`}
                    onClick={() => setType('cash')}
                >
                    Cash
                </button>
                <button
                    className={`filter-btn ${type === 'bank' ? 'active' : ''}`}
                    onClick={() => setType('bank')}
                >
                    Bank
                </button>
            </div>

            {loading ? (
                <div className="loading-container">
                    <div className="spinner"></div>
                </div>
            ) : (
                <div className="card leaderboard-card">
                    <div className="table-container">
                        <table className="leaderboard-table">
                            <thead>
                                <tr>
                                    <th>Rank</th>
                                    <th>Player</th>
                                    <th>Cash</th>
                                    <th>Bank</th>
                                    <th>Total</th>
                                </tr>
                            </thead>
                            <tbody>
                                {leaderboard.map((entry) => (
                                    <tr key={entry.discordId} className={getRankClass(entry.rank)}>
                                        <td className="rank-cell">
                                            <span className="rank-badge">
                                                {getRankEmoji(entry.rank)}
                                            </span>
                                        </td>
                                        <td>
                                            <div className="player-cell">
                                                <img
                                                    src={getAvatarUrl(entry)}
                                                    alt=""
                                                    className="avatar"
                                                />
                                                <span className="player-name">
                                                    {entry.username || 'Unknown'}
                                                </span>
                                            </div>
                                        </td>
                                        <td className="money-cell cash">
                                            ${formatMoney(entry.cash)}
                                        </td>
                                        <td className="money-cell bank">
                                            ${formatMoney(entry.bank)}
                                        </td>
                                        <td className="money-cell total">
                                            ${formatMoney(entry.total)}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>

                    {leaderboard.length === 0 && (
                        <div className="empty-state">
                            <p>No players found</p>
                        </div>
                    )}
                </div>
            )}
        </div>
    )
}

export default Leaderboard
