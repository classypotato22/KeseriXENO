import { useEffect, useState, useRef, useCallback } from 'react'
import { io } from 'socket.io-client'

export function useSocket() {
    const [connected, setConnected] = useState(false)
    const [balance, setBalance] = useState(null)
    const [leaderboardUpdate, setLeaderboardUpdate] = useState(null)
    const socketRef = useRef(null)
    const currentGuildRef = useRef(null)
    const leaderboardListenersRef = useRef(new Set())

    useEffect(() => {
        // Connect to WebSocket
        const socket = io({
            withCredentials: true,
            autoConnect: true
        })

        socketRef.current = socket

        socket.on('connect', () => {
            console.log('[WS] Connected')
            setConnected(true)
            // Request initial balance if we have a guild
            if (currentGuildRef.current) {
                socket.emit('balance:refresh', { guildId: currentGuildRef.current })
            }
        })

        socket.on('disconnect', (reason) => {
            console.log('[WS] Disconnected:', reason)
            setConnected(false)
        })

        socket.on('balance:update', (data) => {
            // Only update if it matches the currently selected guild
            if (!currentGuildRef.current || data.guildId === currentGuildRef.current) {
                setBalance(data)
            }
        })

        socket.on('game:result', (data) => {
            console.log('[WS] Game result:', data)
        })

        // Realtime leaderboard: individual user update
        socket.on('leaderboard:user-update', (data) => {
            if (!currentGuildRef.current || data.guildId === currentGuildRef.current) {
                setLeaderboardUpdate(data)
            }
        })

        // Realtime leaderboard: full update
        socket.on('leaderboard:update', (data) => {
            setLeaderboardUpdate(data)
        })

        socket.on('error', (error) => {
            console.error('[WS] Error:', error)
        })

        return () => {
            socket.disconnect()
        }
    }, [])

    const subscribeToLeaderboard = useCallback(() => {
        socketRef.current?.emit('leaderboard:subscribe')
    }, [])

    const unsubscribeFromLeaderboard = useCallback(() => {
        socketRef.current?.emit('leaderboard:unsubscribe')
    }, [])

    const refreshBalance = useCallback((guildId) => {
        if (guildId) {
            currentGuildRef.current = guildId
            socketRef.current?.emit('balance:refresh', { guildId })
        }
    }, [])

    const onLeaderboardUpdate = useCallback((callback) => {
        leaderboardListenersRef.current.add(callback)
        return () => leaderboardListenersRef.current.delete(callback)
    }, [])

    return {
        connected,
        balance,
        leaderboardUpdate,
        socket: socketRef.current,
        subscribeToLeaderboard,
        unsubscribeFromLeaderboard,
        refreshBalance,
        onLeaderboardUpdate
    }
}
