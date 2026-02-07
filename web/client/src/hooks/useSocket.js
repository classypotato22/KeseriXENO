import { useEffect, useState, useRef } from 'react'
import { io } from 'socket.io-client'

export function useSocket() {
    const [connected, setConnected] = useState(false)
    const [balance, setBalance] = useState(null)
    const socketRef = useRef(null)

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
            // Request initial balance
            socket.emit('balance:refresh')
        })

        socket.on('disconnect', (reason) => {
            console.log('[WS] Disconnected:', reason)
            setConnected(false)
        })

        socket.on('balance:update', (data) => {
            console.log('[WS] Balance update:', data)
            setBalance(data)
        })

        socket.on('game:result', (data) => {
            console.log('[WS] Game result:', data)
            // Could dispatch to a notification system
        })

        socket.on('error', (error) => {
            console.error('[WS] Error:', error)
        })

        return () => {
            socket.disconnect()
        }
    }, [])

    function subscribeToLeaderboard() {
        socketRef.current?.emit('leaderboard:subscribe')
    }

    function unsubscribeFromLeaderboard() {
        socketRef.current?.emit('leaderboard:unsubscribe')
    }

    function refreshBalance() {
        socketRef.current?.emit('balance:refresh')
    }

    return {
        connected,
        balance,
        socket: socketRef.current,
        subscribeToLeaderboard,
        unsubscribeFromLeaderboard,
        refreshBalance
    }
}
