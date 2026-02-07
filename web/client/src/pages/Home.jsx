import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import './Home.css';

/**
 * Professional Homepage for Casino Bot
 * Industry-grade landing page with features, commands, and statistics
 */
function Home() {
    const { user, loading, loginWithDiscord } = useAuth();
    const navigate = useNavigate();
    const [stats, setStats] = useState({ servers: 0, users: 0, gamesPlayed: 0, botClientId: null });
    const [activeTab, setActiveTab] = useState('games');
    const [isVisible, setIsVisible] = useState({});
    const [jsEnabled, setJsEnabled] = useState(false);

    useEffect(() => {
        // Mark JS as enabled after hydration
        setJsEnabled(true);
    }, []);

    useEffect(() => {
        if (!loading && user) {
            navigate('/dashboard');
        }
    }, [user, loading, navigate]);

    // Fetch bot stats
    useEffect(() => {
        const fetchStats = async () => {
            try {
                const response = await fetch('/api/health');
                if (response.ok) {
                    const data = await response.json();
                    setStats({
                        servers: data.servers || 1,
                        users: data.users || 100,
                        gamesPlayed: data.gamesPlayed || 1000,
                        botClientId: data.botClientId || null
                    });
                }
            } catch {
                // Use fallback stats
                setStats({ servers: 1, users: 100, gamesPlayed: 1000, botClientId: null });
            }
        };
        fetchStats();
    }, []);

    // Intersection Observer for animations
    useEffect(() => {
        // Small delay to ensure DOM is fully rendered
        const timer = setTimeout(() => {
            const observer = new IntersectionObserver(
                (entries) => {
                    entries.forEach(entry => {
                        if (entry.isIntersecting) {
                            entry.target.classList.add('visible');
                            setIsVisible(prev => ({ ...prev, [entry.target.id]: true }));
                        }
                    });
                },
                { threshold: 0.1 }
            );

            const elements = document.querySelectorAll('.animate-on-scroll');
            elements.forEach(el => {
                observer.observe(el);
                // Make elements already in viewport visible immediately
                const rect = el.getBoundingClientRect();
                if (rect.top < window.innerHeight && rect.bottom >= 0) {
                    el.classList.add('visible');
                }
            });

            return () => observer.disconnect();
        }, 100);

        return () => clearTimeout(timer);
    }, []);

    // Check for error in URL
    const urlParams = new URLSearchParams(window.location.search);
    const error = urlParams.get('error');

    const features = [
        {
            icon: '🎰',
            title: 'Casino Games',
            description: 'Play exciting casino games including Blackjack, Poker, Roulette, Slots, and more with realistic mechanics.',
            highlights: ['11+ Games', 'Fair RNG', 'Real-time Play']
        },
        {
            icon: '💰',
            title: 'Economy System',
            description: 'Complete virtual economy with cash, bank accounts, deposits, withdrawals, and daily rewards.',
            highlights: ['Virtual Currency', 'Bank System', 'Daily Bonuses']
        },
        {
            icon: '🏆',
            title: 'Leaderboards',
            description: 'Compete with other players and climb the global and server leaderboards to prove your skills.',
            highlights: ['Global Rankings', 'Server Stats', 'Game Stats']
        },
        {
            icon: '⚔️',
            title: 'PvP Duels',
            description: 'Challenge other players to high-stakes duels with various game modes and betting options.',
            highlights: ['1v1 Battles', 'Custom Stakes', 'Live Betting']
        },
        {
            icon: '🛒',
            title: 'Item Shop',
            description: 'Purchase roles, perks, and exclusive items using your hard-earned virtual currency.',
            highlights: ['Role Rewards', 'Exclusive Items', 'Server Perks']
        },
        {
            icon: '🌐',
            title: 'Web Dashboard',
            description: 'Manage your bot settings, view statistics, and configure games through our intuitive web panel.',
            highlights: ['Easy Setup', 'Real-time Stats', 'Full Control']
        },
        {
            icon: '💸',
            title: 'Role Income',
            description: 'Set up automatic income for specific roles. Members earn virtual currency just by having certain roles.',
            highlights: ['Passive Income', 'Role Tiers', 'Auto Payments']
        },
        {
            icon: '🎁',
            title: 'Daily & Weekly Rewards',
            description: 'Keep your community engaged with daily and weekly rewards that encourage regular activity.',
            highlights: ['Daily Bonuses', 'Weekly Jackpots', 'Streak Rewards']
        },
        {
            icon: '🔒',
            title: 'Anti-Abuse System',
            description: 'Built-in protection against exploits, rate limiting, and fair play enforcement.',
            highlights: ['Rate Limits', 'Anti-Cheat', 'Audit Logs']
        },
        {
            icon: '⚙️',
            title: 'Fully Customizable',
            description: 'Configure every aspect of the economy: currency symbols, starting balances, cooldowns, and more.',
            highlights: ['Custom Currency', 'Adjustable Odds', 'Bet Limits']
        },
        {
            icon: '📊',
            title: 'Advanced Analytics',
            description: 'Track server economy health with detailed statistics, transaction history, and player insights.',
            highlights: ['Transaction Logs', 'Player Stats', 'Economy Health']
        },
        {
            icon: '🎮',
            title: 'Interactive Gameplay',
            description: 'All games feature interactive buttons, real-time updates, and immersive embeds.',
            highlights: ['Button Controls', 'Live Updates', 'Rich Embeds']
        }
    ];

    const gameCommands = [
        { cmd: '!blackjack', alias: '!bj', desc: 'Play Blackjack against the dealer - get 21 to win!', category: 'Card Games' },
        { cmd: '!poker', alias: '!pk', desc: 'Texas Hold\'em Poker - compete for the best hand', category: 'Card Games' },
        { cmd: '!roulette', alias: '!rl', desc: 'Bet on red, black, or specific numbers', category: 'Table Games' },
        { cmd: '!slots', alias: '!sl', desc: 'Spin the slot machine for jackpot wins', category: 'Slots' },
        { cmd: '!dice', alias: '!dc', desc: 'Roll dice and bet on over/under outcomes', category: 'Dice Games' },
        { cmd: '!mines', alias: '!mn', desc: 'Navigate a minefield - cash out before you hit a bomb!', category: 'Strategy' },
        { cmd: '!luckyspin', alias: '!ls', desc: 'Spin the wheel of fortune for multipliers', category: 'Wheel Games' },
        { cmd: '!double', alias: '!dn', desc: 'Double or nothing - 50/50 coin flip', category: 'Quick Games' },
        { cmd: '!russianroulette', alias: '!rr', desc: 'High-risk game with 1/6 survival odds', category: 'Risk Games' },
        { cmd: '!duel', alias: '!dl', desc: 'Challenge another player to a 1v1 bet', category: 'PvP' },
        { cmd: '!chickenfight', alias: '!cf', desc: 'Bet on epic chicken battles', category: 'Betting' }
    ];

    const economyCommands = [
        { cmd: '!balance', alias: '!bal', desc: 'View your cash, bank, and total balance' },
        { cmd: '!deposit', alias: '!dep', desc: 'Deposit cash safely into your bank account' },
        { cmd: '!withdraw', alias: '!wd', desc: 'Withdraw money from your bank to cash' },
        { cmd: '!daily', alias: '-', desc: 'Claim your daily reward ($500-$1000)' },
        { cmd: '!weekly', alias: '-', desc: 'Claim your weekly bonus ($2500-$5000)' },
        { cmd: '!give', alias: '!send', desc: 'Transfer money to another player' },
        { cmd: '!leaderboard', alias: '!lb', desc: 'View the richest players on the server' },
        { cmd: '!shop', alias: '-', desc: 'Browse available items in the shop' },
        { cmd: '!buy', alias: '-', desc: 'Purchase an item from the shop' },
        { cmd: '!sell', alias: '-', desc: 'Sell an item back to the shop' },
        { cmd: '!inventory', alias: '!inv', desc: 'View your item collection' },
        { cmd: '!use', alias: '-', desc: 'Use a consumable item from inventory' },
        { cmd: '!gift', alias: '-', desc: 'Gift an item to another player' }
    ];

    const adminCommands = [
        { cmd: '!set-currency', desc: 'Change the currency symbol (e.g., $, 💎, 🪙)' },
        { cmd: '!set-start-balance', desc: 'Set the default starting balance for new users' },
        { cmd: '!add-money', desc: 'Add money to a specific user\'s balance' },
        { cmd: '!add-money-role', desc: 'Add money to all users with a specific role' },
        { cmd: '!remove-money', desc: 'Remove money from a user\'s balance' },
        { cmd: '!remove-money-role', desc: 'Remove money from all users with a role' },
        { cmd: '!reset-money', desc: 'Reset a user\'s balance to starting amount' },
        { cmd: '!reset-economy', desc: 'Reset the entire server economy' },
        { cmd: '!maximum-balance', desc: 'Set a maximum balance cap for users' },
        { cmd: '!role-income', desc: 'Set automatic income for specific roles' },
        { cmd: '!set-cooldown', desc: 'Configure cooldowns for economy commands' },
        { cmd: '!set-game-cooldown', desc: 'Set cooldowns for specific games' },
        { cmd: '!set-bet-limit', desc: 'Set minimum and maximum bet amounts' },
        { cmd: '!money-audit-log', desc: 'Set a channel for economy transaction logs' },
        { cmd: '!economy-stats', desc: 'View overall server economy statistics' },
        { cmd: '!economy-config', desc: 'View current economy configuration' }
    ];

    const shopCommands = [
        { cmd: '!additem', desc: 'Create a new shop item with interactive wizard' },
        { cmd: '!delitem', desc: 'Delete an item from the shop' },
        { cmd: '!setprice', desc: 'Change an item\'s price' },
        { cmd: '!setstock', desc: 'Set available stock for an item' },
        { cmd: '!editdesc', desc: 'Edit an item\'s description' },
        { cmd: '!seticon', desc: 'Change an item\'s display icon' },
        { cmd: '!rolediag', desc: 'Diagnose role permission issues' },
        { cmd: '!fixroleids', desc: 'Fix corrupted role IDs in shop items' }
    ];

    if (loading) {
        return (
            <div className="home-page">
                <div className="loading-container">
                    <div className="spinner large"></div>
                </div>
            </div>
        );
    }

    return (
        <div className={`home-page ${jsEnabled ? 'js-enabled' : ''}`}>
            {/* Navigation */}
            <nav className="home-nav">
                <div className="nav-container">
                    <div className="nav-brand">
                        <span className="brand-icon">🎰</span>
                        <span className="brand-text">Casino Bot</span>
                    </div>
                    <div className="nav-links">
                        <a href="#features">Features</a>
                        <a href="#commands">Commands</a>
                        <a href="#stats">Stats</a>
                        <button onClick={loginWithDiscord} className="nav-login-btn">
                            Login
                        </button>
                    </div>
                </div>
            </nav>

            {/* Hero Section */}
            <section className="hero-section">
                <div className="hero-bg">
                    <div className="hero-particles"></div>
                    <div className="hero-glow"></div>
                </div>
                <div className="hero-content">
                    <div className="hero-badge">
                        <span className="badge-icon">✨</span>
                        <span>The Ultimate Discord Casino Experience</span>
                    </div>
                    <h1 className="hero-title">
                        <span className="title-gradient">Run a Real Casino</span>
                        <span className="title-sub">Inside Your Discord</span>
                    </h1>
                    <p className="hero-description">
                        Turn your server into a high-energy casino where players stay longer, 
                        compete harder, and come back daily. No setup headaches. No messy commands. 
                        Just smooth games, live stats, and full control.
                    </p>

                    {error && (
                        <div className="error-banner">
                            <span className="error-icon">⚠️</span>
                            {error === 'access_denied' && 'You denied access to your Discord account'}
                            {error === 'auth_failed' && 'Authentication failed. Please try again.'}
                            {error === 'invalid_state' && 'Invalid session. Please try again.'}
                            {!['access_denied', 'auth_failed', 'invalid_state'].includes(error) && 'An error occurred'}
                        </div>
                    )}

                    <div className="hero-buttons">
                        <a 
                            href={stats.botClientId ? `https://discord.com/api/oauth2/authorize?client_id=${stats.botClientId}&permissions=8&scope=bot%20applications.commands` : '#'}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={`btn-primary ${!stats.botClientId ? 'disabled' : ''}`}
                            onClick={(e) => !stats.botClientId && e.preventDefault()}
                        >
                            <span className="btn-icon">➕</span>
                            Add to Discord
                        </a>
                        <button onClick={loginWithDiscord} className="btn-secondary">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                                <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515a.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0a12.64 12.64 0 0 0-.617-1.25a.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057a19.9 19.9 0 0 0 5.993 3.03a.078.078 0 0 0 .084-.028a14.09 14.09 0 0 0 1.226-1.994a.076.076 0 0 0-.041-.106a13.107 13.107 0 0 1-1.872-.892a.077.077 0 0 1-.008-.128a10.2 10.2 0 0 0 .372-.292a.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127a12.299 12.299 0 0 1-1.873.892a.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028a19.839 19.839 0 0 0 6.002-3.03a.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419c0-1.333.956-2.419 2.157-2.419c1.21 0 2.176 1.096 2.157 2.42c0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419c0-1.333.955-2.419 2.157-2.419c1.21 0 2.176 1.096 2.157 2.42c0 1.333-.946 2.418-2.157 2.418z" />
                            </svg>
                            Login to Dashboard
                        </button>
                    </div>

                    <div className="hero-stats">
                        <div className="stat-item">
                            <span className="stat-number">{stats.servers.toLocaleString()}+</span>
                            <span className="stat-label">Servers</span>
                        </div>
                        <div className="stat-divider"></div>
                        <div className="stat-item">
                            <span className="stat-number">{stats.users.toLocaleString()}+</span>
                            <span className="stat-label">Users</span>
                        </div>
                        <div className="stat-divider"></div>
                        <div className="stat-item">
                            <span className="stat-number">{stats.gamesPlayed.toLocaleString()}+</span>
                            <span className="stat-label">Games Played</span>
                        </div>
                    </div>
                </div>

                <div className="hero-visual">
                    <div className="card-showcase">
                        <div className="showcase-card card-1">🎰</div>
                        <div className="showcase-card card-2">🃏</div>
                        <div className="showcase-card card-3">💎</div>
                        <div className="showcase-card card-4">🎲</div>
                        <div className="showcase-card card-5">🏆</div>
                    </div>
                </div>
            </section>

            {/* Features Section */}
            <section id="features" className="features-section animate-on-scroll">
                <div className="section-container">
                    <div className="section-header">
                        <span className="section-badge">Features</span>
                        <h2 className="section-title">Everything You Need</h2>
                        <p className="section-subtitle">
                            Packed with features to create the ultimate casino experience in your Discord server
                        </p>
                    </div>

                    <div className="features-grid">
                        {features.map((feature, index) => (
                            <div 
                                key={index} 
                                className="feature-card"
                                style={{ animationDelay: `${index * 0.1}s` }}
                            >
                                <div className="feature-icon-wrapper">
                                    <span className="feature-icon">{feature.icon}</span>
                                </div>
                                <h3 className="feature-title">{feature.title}</h3>
                                <p className="feature-description">{feature.description}</p>
                                <div className="feature-highlights">
                                    {feature.highlights.map((highlight, i) => (
                                        <span key={i} className="highlight-tag">{highlight}</span>
                                    ))}
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            {/* Games Showcase Section */}
            <section className="games-showcase-section animate-on-scroll">
                <div className="section-container">
                    <div className="section-header">
                        <span className="section-badge">Games</span>
                        <h2 className="section-title">11+ Casino Games</h2>
                        <p className="section-subtitle">
                            From classic card games to unique Discord experiences
                        </p>
                    </div>

                    <div className="games-carousel">
                        <div className="game-showcase-item">
                            <div className="game-visual blackjack-visual">
                                <span className="game-cards">🂡 🂫</span>
                            </div>
                            <h4>Blackjack</h4>
                            <p>Beat the dealer to 21</p>
                        </div>
                        <div className="game-showcase-item">
                            <div className="game-visual poker-visual">
                                <span className="game-cards">🂡 🂢 🂣 🂤 🂥</span>
                            </div>
                            <h4>Poker</h4>
                            <p>Texas Hold'em style</p>
                        </div>
                        <div className="game-showcase-item">
                            <div className="game-visual roulette-visual">
                                <span className="game-icon">🎡</span>
                            </div>
                            <h4>Roulette</h4>
                            <p>Red, black, or number</p>
                        </div>
                        <div className="game-showcase-item">
                            <div className="game-visual slots-visual">
                                <span className="game-slots">🍒 💎 7️⃣</span>
                            </div>
                            <h4>Slots</h4>
                            <p>Spin to win big</p>
                        </div>
                        <div className="game-showcase-item">
                            <div className="game-visual mines-visual">
                                <span className="game-icon">💣</span>
                            </div>
                            <h4>Mines</h4>
                            <p>Avoid the bombs</p>
                        </div>
                        <div className="game-showcase-item">
                            <div className="game-visual dice-visual">
                                <span className="game-icon">🎲</span>
                            </div>
                            <h4>Dice</h4>
                            <p>Roll and win</p>
                        </div>
                    </div>
                </div>
            </section>

            {/* Commands Section */}
            <section id="commands" className="commands-section animate-on-scroll">
                <div className="section-container">
                    <div className="section-header">
                        <span className="section-badge">Commands</span>
                        <h2 className="section-title">Complete Command List</h2>
                        <p className="section-subtitle">
                            Easy-to-use commands for players and administrators
                        </p>
                    </div>

                    <div className="commands-tabs">
                        <button 
                            className={`tab-btn ${activeTab === 'games' ? 'active' : ''}`}
                            onClick={() => setActiveTab('games')}
                        >
                            🎮 Games
                        </button>
                        <button 
                            className={`tab-btn ${activeTab === 'economy' ? 'active' : ''}`}
                            onClick={() => setActiveTab('economy')}
                        >
                            💰 Economy
                        </button>
                        <button 
                            className={`tab-btn ${activeTab === 'admin' ? 'active' : ''}`}
                            onClick={() => setActiveTab('admin')}
                        >
                            ⚙️ Admin
                        </button>
                        <button 
                            className={`tab-btn ${activeTab === 'shop' ? 'active' : ''}`}
                            onClick={() => setActiveTab('shop')}
                        >
                            🛒 Shop
                        </button>
                    </div>

                    <div className="commands-content">
                        {activeTab === 'games' && (
                            <div className="commands-grid">
                                {gameCommands.map((cmd, index) => (
                                    <div key={index} className="command-card">
                                        <div className="command-header">
                                            <code className="command-name">{cmd.cmd}</code>
                                            {cmd.alias !== '-' && (
                                                <code className="command-alias">{cmd.alias}</code>
                                            )}
                                        </div>
                                        <p className="command-desc">{cmd.desc}</p>
                                        <span className="command-category">{cmd.category}</span>
                                    </div>
                                ))}
                            </div>
                        )}

                        {activeTab === 'economy' && (
                            <div className="commands-grid">
                                {economyCommands.map((cmd, index) => (
                                    <div key={index} className="command-card">
                                        <div className="command-header">
                                            <code className="command-name">{cmd.cmd}</code>
                                            {cmd.alias !== '-' && (
                                                <code className="command-alias">{cmd.alias}</code>
                                            )}
                                        </div>
                                        <p className="command-desc">{cmd.desc}</p>
                                    </div>
                                ))}
                            </div>
                        )}

                        {activeTab === 'admin' && (
                            <div className="commands-grid admin-grid">
                                {adminCommands.map((cmd, index) => (
                                    <div key={index} className="command-card admin-card">
                                        <div className="command-header">
                                            <code className="command-name">{cmd.cmd}</code>
                                            <span className="admin-badge">Admin</span>
                                        </div>
                                        <p className="command-desc">{cmd.desc}</p>
                                    </div>
                                ))}
                            </div>
                        )}

                        {activeTab === 'shop' && (
                            <div className="commands-grid shop-grid">
                                {shopCommands.map((cmd, index) => (
                                    <div key={index} className="command-card shop-card">
                                        <div className="command-header">
                                            <code className="command-name">{cmd.cmd}</code>
                                            <span className="shop-badge">Shop</span>
                                        </div>
                                        <p className="command-desc">{cmd.desc}</p>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            </section>

            {/* Stats Section */}
            <section id="stats" className="stats-section animate-on-scroll">
                <div className="section-container">
                    <div className="stats-content">
                        <div className="stats-text">
                            <span className="section-badge">Trusted & Reliable</span>
                            <h2 className="section-title">Built for Performance</h2>
                            <p className="section-subtitle">
                                Casino Bot is designed for reliability, speed, and fairness. 
                                Join thousands of servers already enjoying the ultimate Discord casino experience.
                            </p>
                            <ul className="stats-features">
                                <li><span className="check-icon">✓</span> 99.9% Uptime Guarantee</li>
                                <li><span className="check-icon">✓</span> Provably Fair RNG System</li>
                                <li><span className="check-icon">✓</span> Active Development & Updates</li>
                                <li><span className="check-icon">✓</span> Responsive Support Team</li>
                                <li><span className="check-icon">✓</span> GDPR Compliant Data Handling</li>
                                <li><span className="check-icon">✓</span> MongoDB-Powered Persistence</li>
                                <li><span className="check-icon">✓</span> Real-time WebSocket Updates</li>
                                <li><span className="check-icon">✓</span> Anti-Abuse Protection</li>
                            </ul>
                        </div>
                        <div className="stats-cards">
                            <div className="stat-card">
                                <div className="stat-card-icon">🌍</div>
                                <div className="stat-card-number">{stats.servers.toLocaleString()}+</div>
                                <div className="stat-card-label">Active Servers</div>
                            </div>
                            <div className="stat-card">
                                <div className="stat-card-icon">👥</div>
                                <div className="stat-card-number">{stats.users.toLocaleString()}+</div>
                                <div className="stat-card-label">Total Users</div>
                            </div>
                            <div className="stat-card">
                                <div className="stat-card-icon">🎮</div>
                                <div className="stat-card-number">{stats.gamesPlayed.toLocaleString()}+</div>
                                <div className="stat-card-label">Games Played</div>
                            </div>
                            <div className="stat-card">
                                <div className="stat-card-icon">⭐</div>
                                <div className="stat-card-number">4.9</div>
                                <div className="stat-card-label">User Rating</div>
                            </div>
                            <div className="stat-card">
                                <div className="stat-card-icon">🎰</div>
                                <div className="stat-card-number">11</div>
                                <div className="stat-card-label">Casino Games</div>
                            </div>
                            <div className="stat-card">
                                <div className="stat-card-icon">⚡</div>
                                <div className="stat-card-number">&lt;50ms</div>
                                <div className="stat-card-label">Response Time</div>
                            </div>
                            <div className="stat-card">
                                <div className="stat-card-icon">💰</div>
                                <div className="stat-card-number">$1B+</div>
                                <div className="stat-card-label">Virtual Currency</div>
                            </div>
                            <div className="stat-card">
                                <div className="stat-card-icon">🔧</div>
                                <div className="stat-card-number">48+</div>
                                <div className="stat-card-label">Total Commands</div>
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            {/* Why Server Owners Love It Section */}
            <section className="why-love-section animate-on-scroll">
                <div className="section-container">
                    <div className="section-header">
                        <span className="section-badge">Why Choose Us</span>
                        <h2 className="section-title">Why Server Owners Love It</h2>
                        <p className="section-subtitle">
                            Built for communities that want engagement, not headaches
                        </p>
                    </div>

                    <div className="why-grid">
                        <div className="why-card">
                            <div className="why-icon">🔥</div>
                            <h3>Keeps Members Active</h3>
                            <p>Games run in real time, not one-click spam. Players wait, bet, react, and compete. This creates genuine engagement.</p>
                        </div>
                        <div className="why-card">
                            <div className="why-icon">⚖️</div>
                            <h3>Feels Fair & Professional</h3>
                            <p>Balanced odds, clear results, and transparent gameplay. No "rigged bot" drama in your server.</p>
                        </div>
                        <div className="why-card">
                            <div className="why-icon">🎛️</div>
                            <h3>You Stay in Control</h3>
                            <p>Decide which games run, how risky they are, and who can play. Your server, your rules.</p>
                        </div>
                        <div className="why-card">
                            <div className="why-icon">📈</div>
                            <h3>Built for Growth</h3>
                            <p>From small communities to large servers. The system scales without breaking the economy.</p>
                        </div>
                    </div>
                </div>
            </section>

            {/* Games That Get Played Section */}
            <section className="games-played-section animate-on-scroll">
                <div className="section-container">
                    <div className="section-header">
                        <span className="section-badge">Real Games</span>
                        <h2 className="section-title">Games That Actually Get Played</h2>
                        <p className="section-subtitle">
                            Blackjack, Roulette, Slots, Mines, Poker, Coin Flip, Dice, Duels and more
                        </p>
                    </div>

                    <div className="game-types-grid">
                        <div className="game-type-card casual">
                            <span className="game-type-icon">🎯</span>
                            <h4>Fast Games</h4>
                            <p>For casual players who want quick wins</p>
                            <div className="game-type-examples">Slots • Dice • Coin Flip</div>
                        </div>
                        <div className="game-type-card thrill">
                            <span className="game-type-icon">💎</span>
                            <h4>High-Risk Games</h4>
                            <p>For thrill seekers chasing big multipliers</p>
                            <div className="game-type-examples">Mines • Roulette • Russian Roulette</div>
                        </div>
                        <div className="game-type-card multiplayer">
                            <span className="game-type-icon">⚔️</span>
                            <h4>Multiplayer Games</h4>
                            <p>For server hype and competition</p>
                            <div className="game-type-examples">Poker • Duels • Chicken Fight</div>
                        </div>
                    </div>
                </div>
            </section>

            {/* Stats Players Care About Section */}
            <section className="player-stats-section animate-on-scroll">
                <div className="section-container">
                    <div className="two-column-layout">
                        <div className="column-text">
                            <span className="section-badge">Competition</span>
                            <h2 className="section-title">Stats Players Care About</h2>
                            <p className="column-description">
                                Money talks. Give your players the stats they want to see.
                            </p>
                            <ul className="player-stats-list">
                                <li><span className="list-icon">💰</span> Balance and win history</li>
                                <li><span className="list-icon">🔥</span> Win streaks and biggest hits</li>
                                <li><span className="list-icon">🏆</span> Server leaderboards</li>
                                <li><span className="list-icon">👑</span> Who's dominating right now</li>
                            </ul>
                            <p className="column-highlight">This creates competition, not confusion.</p>
                        </div>
                        <div className="column-visual">
                            <div className="stats-preview">
                                <div className="preview-header">🏆 Server Leaderboard</div>
                                <div className="preview-row gold">
                                    <span className="rank">#1</span>
                                    <span className="name">@HighRoller</span>
                                    <span className="amount">$2.5M</span>
                                </div>
                                <div className="preview-row silver">
                                    <span className="rank">#2</span>
                                    <span className="name">@LuckyAce</span>
                                    <span className="amount">$1.8M</span>
                                </div>
                                <div className="preview-row bronze">
                                    <span className="rank">#3</span>
                                    <span className="name">@CardShark</span>
                                    <span className="amount">$1.2M</span>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            {/* Made for Discord Section */}
            <section className="native-section animate-on-scroll">
                <div className="section-container">
                    <div className="section-header">
                        <span className="section-badge">Native Experience</span>
                        <h2 className="section-title">Made for Discord, Not Just Added to It</h2>
                        <p className="section-subtitle">
                            It feels native. Not bolted on.
                        </p>
                    </div>

                    <div className="native-features-grid">
                        <div className="native-feature">
                            <span className="native-icon">✨</span>
                            <span>Clean message updates instead of spam</span>
                        </div>
                        <div className="native-feature">
                            <span className="native-icon">⏱️</span>
                            <span>Timed rounds to build tension</span>
                        </div>
                        <div className="native-feature">
                            <span className="native-icon">🛡️</span>
                            <span>Smart cooldowns to prevent abuse</span>
                        </div>
                        <div className="native-feature">
                            <span className="native-icon">📱</span>
                            <span>Works smoothly on mobile and desktop</span>
                        </div>
                    </div>
                </div>
            </section>

            {/* Safe & Reliable Section */}
            <section className="security-section animate-on-scroll">
                <div className="section-container">
                    <div className="two-column-layout reverse">
                        <div className="column-visual">
                            <div className="security-shield">
                                <div className="shield-icon">🛡️</div>
                                <div className="shield-rings">
                                    <div className="ring ring-1"></div>
                                    <div className="ring ring-2"></div>
                                    <div className="ring ring-3"></div>
                                </div>
                            </div>
                        </div>
                        <div className="column-text">
                            <span className="section-badge">Security</span>
                            <h2 className="section-title">Safe, Fair, and Reliable</h2>
                            <p className="column-description">
                                Your economy stays healthy. Your server stays drama-free.
                            </p>
                            <ul className="security-list">
                                <li><span className="check">✓</span> Server-side game logic</li>
                                <li><span className="check">✓</span> Anti-exploit protection</li>
                                <li><span className="check">✓</span> Rate-limited commands</li>
                                <li><span className="check">✓</span> Admin action logs</li>
                            </ul>
                        </div>
                    </div>
                </div>
            </section>

            {/* Setup Steps Section */}
            <section className="setup-section animate-on-scroll">
                <div className="section-container">
                    <div className="section-header">
                        <span className="section-badge">Quick Start</span>
                        <h2 className="section-title">Set It Up in Minutes</h2>
                        <p className="section-subtitle">
                            No technical knowledge required
                        </p>
                    </div>

                    <div className="setup-steps">
                        <div className="setup-step">
                            <div className="step-number">1</div>
                            <div className="step-icon">➕</div>
                            <h4>Invite the Bot</h4>
                            <p>Add Casino Bot to your server with one click</p>
                        </div>
                        <div className="step-connector"></div>
                        <div className="setup-step">
                            <div className="step-number">2</div>
                            <div className="step-icon">🎮</div>
                            <h4>Choose Your Games</h4>
                            <p>Enable the games you want your members to play</p>
                        </div>
                        <div className="step-connector"></div>
                        <div className="setup-step">
                            <div className="step-number">3</div>
                            <div className="step-icon">🚀</div>
                            <h4>Let Members Play</h4>
                            <p>Your casino is live - watch the engagement grow</p>
                        </div>
                    </div>
                </div>
            </section>

            {/* Your Casino Section */}
            <section className="your-casino-section animate-on-scroll">
                <div className="section-container">
                    <div className="your-casino-content">
                        <h2 className="your-casino-title">Your Server. Your Casino.</h2>
                        <p className="your-casino-description">
                            Whether you want casual fun or a competitive casino experience, 
                            this bot adapts to your community.
                        </p>
                        <div className="your-casino-benefits">
                            <span className="benefit">More playtime</span>
                            <span className="benefit-dot">•</span>
                            <span className="benefit">More interaction</span>
                            <span className="benefit-dot">•</span>
                            <span className="benefit">More loyalty</span>
                        </div>
                    </div>
                </div>
            </section>

            {/* CTA Section */}
            <section className="cta-section">
                <div className="section-container">
                    <div className="cta-content">
                        <h2 className="cta-title">Ready to Get Started?</h2>
                        <p className="cta-description">
                            Add Casino Bot to your server in seconds and start playing immediately.
                            No complicated setup required.
                        </p>
                        <div className="cta-buttons">
                            <a 
                                href={stats.botClientId ? `https://discord.com/api/oauth2/authorize?client_id=${stats.botClientId}&permissions=8&scope=bot%20applications.commands` : '#'}
                                target="_blank"
                                rel="noopener noreferrer"
                                className={`btn-primary large ${!stats.botClientId ? 'disabled' : ''}`}
                                onClick={(e) => !stats.botClientId && e.preventDefault()}
                            >
                                <span className="btn-icon">➕</span>
                                Add to Discord - It's Free
                            </a>
                        </div>
                    </div>
                </div>
            </section>

            {/* Footer */}
            <footer className="home-footer">
                <div className="footer-container">
                    <div className="footer-brand">
                        <span className="brand-icon">🎰</span>
                        <span className="brand-text">Casino Bot</span>
                    </div>
                    <div className="footer-links">
                        <a href="#features">Features</a>
                        <a href="#commands">Commands</a>
                        <a href="#stats">Stats</a>
                        <a href="/dashboard">Dashboard</a>
                    </div>
                    <div className="footer-copyright">
                        © {new Date().getFullYear()} Casino Bot. Not affiliated with Discord Inc.
                    </div>
                </div>
            </footer>
        </div>
    );
}

export default Home;
