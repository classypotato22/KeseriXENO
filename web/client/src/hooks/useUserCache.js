import { useEffect, useState, useCallback, useRef } from 'react'
import { useSocket } from './useSocket'

/**
 * Website-side User Cache Hook
 * 
 * Provides user resolution with:
 * - In-memory cache (fastest)
 * - WebSocket real-time updates
 * - API fallback for missing users
 * 
 * GUARANTEE: Never returns "Unknown" - always provides displayable data
 */

// Global user cache (shared across hook instances)
const userCache = new Map()
const pendingResolutions = new Set()
const CACHE_TTL = 10 * 60 * 1000 // 10 minutes

/**
 * Get avatar URL for a user
 */
function getAvatarUrl(user, size = 128) {
    if (!user || !user.avatar) {
        const index = Number(BigInt(user?.discordId || '0') % 5n)
        return `https://cdn.discordapp.com/embed/avatars/${index}.png`
    }
    const ext = user.avatar.startsWith('a_') ? 'gif' : 'png'
    return `https://cdn.discordapp.com/avatars/${user.discordId}/${user.avatar}.${ext}?size=${size}`
}

/**
 * Create a fallback user object (never shows "Unknown")
 */
function createFallbackUser(discordId) {
    return {
        discordId,
        username: `User #${discordId.slice(-4)}`,
        displayName: `User #${discordId.slice(-4)}`,
        avatar: null,
        avatarUrl: getAvatarUrl({ discordId }),
        resolved: false,
        pending: true
    }
}

/**
 * Check if cached user is still valid
 */
function isCacheValid(entry) {
    return entry && (Date.now() - entry.cachedAt < CACHE_TTL)
}

export function useUserCache() {
    const { connected, socket } = useSocket()
    const [cacheVersion, setCacheVersion] = useState(0)
    const resolveTimeoutRef = useRef(null)
    const pendingBatchRef = useRef(new Set())

    // Force re-render when cache updates
    const invalidateCache = useCallback(() => {
        setCacheVersion(v => v + 1)
    }, [])

    // Handle user update from WebSocket
    useEffect(() => {
        if (!socket) return

        const handleUserUpdate = (userData) => {
            if (!userData?.discordId) return
            
            userCache.set(userData.discordId, {
                ...userData,
                avatarUrl: userData.avatarUrl || getAvatarUrl(userData),
                resolved: true,
                cachedAt: Date.now()
            })
            pendingResolutions.delete(userData.discordId)
            invalidateCache()
        }

        const handleBulkUpdate = (data) => {
            if (!data?.users) return

            for (const user of data.users) {
                userCache.set(user.discordId, {
                    ...user,
                    avatarUrl: user.avatarUrl || getAvatarUrl(user),
                    resolved: true,
                    cachedAt: Date.now()
                })
                pendingResolutions.delete(user.discordId)
            }
            invalidateCache()
        }

        const handleUsersResolved = (data) => {
            if (!data?.users) return

            for (const user of data.users) {
                userCache.set(user.discordId, {
                    ...user,
                    avatarUrl: user.avatarUrl || getAvatarUrl(user),
                    resolved: user.resolved !== false,
                    cachedAt: Date.now()
                })
                pendingResolutions.delete(user.discordId)
            }
            invalidateCache()
        }

        socket.on('user:update', handleUserUpdate)
        socket.on('users:bulk-update', handleBulkUpdate)
        socket.on('users:resolved', handleUsersResolved)
        socket.on('user:data', handleUserUpdate)

        return () => {
            socket.off('user:update', handleUserUpdate)
            socket.off('users:bulk-update', handleBulkUpdate)
            socket.off('users:resolved', handleUsersResolved)
            socket.off('user:data', handleUserUpdate)
        }
    }, [socket, invalidateCache])

    /**
     * Resolve a single user - NEVER returns null or "Unknown"
     */
    const resolveUser = useCallback((discordId) => {
        if (!discordId) return createFallbackUser('0')

        // Check cache first
        const cached = userCache.get(discordId)
        if (isCacheValid(cached) && cached.resolved) {
            return cached
        }

        // Add to pending batch for resolution
        if (!pendingResolutions.has(discordId)) {
            pendingResolutions.add(discordId)
            pendingBatchRef.current.add(discordId)

            // Debounce batch resolution
            if (resolveTimeoutRef.current) {
                clearTimeout(resolveTimeoutRef.current)
            }

            resolveTimeoutRef.current = setTimeout(() => {
                const ids = Array.from(pendingBatchRef.current)
                pendingBatchRef.current.clear()

                if (ids.length > 0 && socket?.connected) {
                    socket.emit('users:resolve', ids)
                } else if (ids.length > 0) {
                    // Fallback to API if WebSocket not connected
                    resolveUsersViaAPI(ids).then(() => invalidateCache())
                }
            }, 50) // 50ms debounce
        }

        // Return cached data or fallback (never "Unknown")
        return cached || createFallbackUser(discordId)
    }, [socket, invalidateCache])

    /**
     * Resolve multiple users at once
     */
    const resolveUsers = useCallback((discordIds) => {
        if (!discordIds || discordIds.length === 0) return new Map()

        const result = new Map()
        const missing = []

        for (const id of discordIds) {
            const cached = userCache.get(id)
            if (isCacheValid(cached) && cached.resolved) {
                result.set(id, cached)
            } else {
                result.set(id, createFallbackUser(id))
                if (!pendingResolutions.has(id)) {
                    missing.push(id)
                    pendingResolutions.add(id)
                }
            }
        }

        // Request missing users
        if (missing.length > 0) {
            if (socket?.connected) {
                socket.emit('users:resolve', missing)
            } else {
                resolveUsersViaAPI(missing).then(() => invalidateCache())
            }
        }

        return result
    }, [socket, invalidateCache])

    /**
     * Preload users (for dashboard initialization)
     */
    const preloadUsers = useCallback(async (discordIds) => {
        if (!discordIds || discordIds.length === 0) return

        const missing = discordIds.filter(id => {
            const cached = userCache.get(id)
            return !isCacheValid(cached)
        })

        if (missing.length === 0) return

        try {
            const response = await fetch('/api/users/resolve', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'include',
                body: JSON.stringify({ discordIds: missing })
            })

            if (response.ok) {
                const data = await response.json()
                for (const user of data.users || []) {
                    userCache.set(user.discordId, {
                        ...user,
                        avatarUrl: user.avatarUrl || getAvatarUrl(user),
                        resolved: true,
                        cachedAt: Date.now()
                    })
                }
                invalidateCache()
            }
        } catch (error) {
            console.error('[UserCache] Preload error:', error)
        }
    }, [invalidateCache])

    /**
     * Get user from cache only (no resolution)
     */
    const getCachedUser = useCallback((discordId) => {
        const cached = userCache.get(discordId)
        return isCacheValid(cached) ? cached : null
    }, [cacheVersion])

    /**
     * Hydrate cache with user data (from leaderboard, etc.)
     */
    const hydrateCache = useCallback((users) => {
        if (!users || users.length === 0) return

        for (const user of users) {
            if (user.discordId) {
                userCache.set(user.discordId, {
                    discordId: user.discordId,
                    username: user.username || `User #${user.discordId.slice(-4)}`,
                    displayName: user.displayName || user.username || `User #${user.discordId.slice(-4)}`,
                    avatar: user.avatar || null,
                    avatarUrl: getAvatarUrl(user),
                    resolved: !!user.username,
                    cachedAt: Date.now()
                })
            }
        }
        invalidateCache()
    }, [invalidateCache])

    /**
     * Clear cache
     */
    const clearCache = useCallback(() => {
        userCache.clear()
        pendingResolutions.clear()
        invalidateCache()
    }, [invalidateCache])

    /**
     * Get cache stats
     */
    const getCacheStats = useCallback(() => {
        let valid = 0
        let expired = 0
        const now = Date.now()

        for (const entry of userCache.values()) {
            if (now - entry.cachedAt < CACHE_TTL) {
                valid++
            } else {
                expired++
            }
        }

        return {
            size: userCache.size,
            valid,
            expired,
            pending: pendingResolutions.size
        }
    }, [cacheVersion])

    return {
        resolveUser,
        resolveUsers,
        preloadUsers,
        getCachedUser,
        hydrateCache,
        clearCache,
        getCacheStats,
        getAvatarUrl
    }
}

/**
 * API fallback for user resolution
 */
async function resolveUsersViaAPI(discordIds) {
    try {
        const response = await fetch('/api/users/resolve', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ discordIds })
        })

        if (response.ok) {
            const data = await response.json()
            for (const user of data.users || []) {
                userCache.set(user.discordId, {
                    ...user,
                    avatarUrl: user.avatarUrl || getAvatarUrl(user),
                    resolved: true,
                    cachedAt: Date.now()
                })
                pendingResolutions.delete(user.discordId)
            }
        }
    } catch (error) {
        console.error('[UserCache] API resolution error:', error)
    }
}

export default useUserCache
