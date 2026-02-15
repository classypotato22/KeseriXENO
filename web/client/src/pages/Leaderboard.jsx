import { useEffect, useState } from 'react'
import { useSocket } from '../hooks/useSocket'
import { useUserCache } from '../hooks/useUserCache'
import { useGuildContext } from '../hooks/useGuildContext'
import './Leaderboard.css'

function Leaderboard() {
    const { subscribeToLeaderboard, unsubscribeFromLeaderboard, leaderboardUpdate } = useSocket()
    const { hydrateCache, resolveUser, getAvatarUrl } = useUserCache()
    const { selectedGuild } = useGuildContext()
    const [leaderboard, setLeaderboard] = useState([])
    const [type, setType] = useState('total')
    const [loading, setLoading] = useState(true)

    useEffect(() => {
        subscribeToLeaderboard()
        return () => unsubscribeFromLeaderboard()
    }, [])

    useEffect(() => {
        if (selectedGuild?.id) {
            fetchLeaderboard(selectedGuild.id)
        }
    }, [type, selectedGuild?.id])

    // Realtime leaderboard updates
    useEffect(() => {
        if (!leaderboardUpdate) return
        if (leaderboardUpdate.guildId && leaderboardUpdate.guildId !== selectedGuild?.id) return

        // Full leaderboard replacement
        if (leaderboardUpdate.leaderboard) {
            hydrateCache(leaderboardUpdate.leaderboard)
            setLeaderboard(leaderboardUpdate.leaderboard)
            return
        }

        // Single user update — update in place and re-sort
        if (leaderboardUpdate.discordId) {
            setLeaderboard(prev => {
                const updated = prev.map(entry => {
                    if (entry.discordId === leaderboardUpdate.discordId) {
                        return {
                            ...entry,
                            cash: leaderboardUpdate.cash,
                            bank: leaderboardUpdate.bank,
                            total: leaderboardUpdate.total
                        }
                    }
                    return entry
                })

                // Re-sort based on current type
                const sortKey = type === 'cash' ? 'cash' : type === 'bank' ? 'bank' : 'total'
                updated.sort((a, b) => (b[sortKey] || 0) - (a[sortKey] || 0))

                // Re-assign ranks
                return updated.map((entry, index) => ({ ...entry, rank: index + 1 }))
            })
        }
    }, [leaderboardUpdate, selectedGuild?.id, type])

    async function fetchLeaderboard(guildId) {
        if (!guildId) return
        
        setLoading(true)
        try {
            const res = await fetch(`/api/leaderboard/${guildId}?type=${type}&limit=25`)
            if (res.ok) {
                const data = await res.json()
                const entries = data.leaderboard || []
                
                // Hydrate user cache with leaderboard data
                hydrateCache(entries)
                
                setLeaderboard(entries)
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

    // Use UserCache for avatar resolution - NEVER shows broken images
    const getEntryAvatarUrl = (entry) => {
        const user = resolveUser(entry.discordId)
        return user.avatarUrl || getAvatarUrl(entry)
    }

    // Use UserCache for username - NEVER shows "Unknown"
    const getEntryUsername = (entry) => {
        const user = resolveUser(entry.discordId)
        return user.displayName || user.username || entry.displayName || entry.username || `User #${entry.discordId?.slice(-4) || '0000'}`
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
                                                    src={getEntryAvatarUrl(entry)}
                                                    alt=""
                                                    className="avatar"
                                                    onError={(e) => {
                                                        // Fallback to default avatar on error
                                                        const index = Number(BigInt(entry.discordId || '0') % 5n)
                                                        e.target.src = `https://cdn.discordapp.com/embed/avatars/${index}.png`
                                                    }}
                                                />
                                                <span className="player-name">
                                                    {getEntryUsername(entry)}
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
