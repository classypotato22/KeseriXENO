import { createContext, useContext, useState, useEffect, createElement } from 'react'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
    const [user, setUser] = useState(null)
    const [loading, setLoading] = useState(true)
    const [csrfToken, setCsrfToken] = useState(null)

    useEffect(() => {
        checkAuth()
    }, [])

    async function checkAuth() {
        try {
            const res = await fetch('/api/auth/me')
            const data = await res.json()

            if (data.authenticated) {
                setUser(data.user)
                setCsrfToken(data.csrfToken)
            } else {
                setUser(null)
            }
        } catch (error) {
            console.error('Auth check failed:', error)
            setUser(null)
        } finally {
            setLoading(false)
        }
    }

    async function logout() {
        try {
            await fetch('/api/auth/logout', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-CSRF-Token': csrfToken
                }
            })
        } catch (error) {
            console.error('Logout error:', error)
        }
        setUser(null)
        window.location.href = '/'
    }

    function loginWithDiscord() {
        window.location.href = '/api/auth/discord'
    }

    const value = {
        user,
        loading,
        csrfToken,
        logout,
        loginWithDiscord,
        checkAuth
    }

    return createElement(AuthContext.Provider, { value }, children)
}

export function useAuth() {
    const context = useContext(AuthContext)
    if (!context) {
        throw new Error('useAuth must be used within AuthProvider')
    }
    return context
}
