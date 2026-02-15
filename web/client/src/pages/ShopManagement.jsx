import { useState, useEffect, useCallback } from 'react';
import { useGuildContext } from '../hooks/useGuildContext';
import { useAuth } from '../hooks/useAuth';
import './ShopManagement.css';

/**
 * Shop Management Page
 * Create, edit, and delete shop items from the web panel
 */
function ShopManagement() {
    const { selectedGuild } = useGuildContext();
    const { csrfToken } = useAuth();
    
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState(null);
    const [success, setSuccess] = useState(null);
    const [activeTab, setActiveTab] = useState('items');
    
    // Shop data state
    const [items, setItems] = useState([]);
    const [stats, setStats] = useState(null);
    const [inventories, setInventories] = useState([]);
    const [searchQuery, setSearchQuery] = useState('');
    
    // Modal state
    const [showItemModal, setShowItemModal] = useState(false);
    const [editingItem, setEditingItem] = useState(null);


    // New item form
    const [itemForm, setItemForm] = useState({
        name: '',
        description: '',
        price: 100,
        icon: '🔹',
        stockRemaining: -1,
        inventory: true,
        usable: false,
        sellable: true,
        tradable: true,
        roleRequired: '',
        roleGiven: '',
        roleRemoved: '',
        requiredBalance: 0,
        usageMessage: '',
        category: 'general'
    });



    // Fetch shop items
    const fetchItems = useCallback(async () => {
        if (!selectedGuild) return;
        
        setLoading(true);
        setError(null);
        
        try {
            const params = new URLSearchParams();
            if (searchQuery) params.append('search', searchQuery);
            
            const res = await fetch(`/api/admin/shop/${selectedGuild.id}/items?${params}`, {
                credentials: 'include'
            });
            if (!res.ok) throw new Error('Failed to fetch items');
            
            const data = await res.json();
            setItems(data.items || []);
            setStats(data.stats || null);
        } catch (err) {
            console.error('Fetch items error:', err);
            setError('Failed to load shop items');
        } finally {
            setLoading(false);
        }
    }, [selectedGuild, searchQuery]);

    // Fetch shop statistics
    const fetchStats = useCallback(async () => {
        if (!selectedGuild) return;
        
        try {
            const res = await fetch(`/api/admin/shop/${selectedGuild.id}/stats`, {
                credentials: 'include'
            });
            if (!res.ok) return;
            
            const data = await res.json();
            setStats(data.stats);
        } catch (err) {
            console.error('Fetch stats error:', err);
        }
    }, [selectedGuild]);

    // Fetch inventories
    const fetchInventories = useCallback(async () => {
        if (!selectedGuild) return;
        
        try {
            const res = await fetch(`/api/admin/shop/${selectedGuild.id}/inventories`, {
                credentials: 'include'
            });
            if (!res.ok) return;
            
            const data = await res.json();
            setInventories(data.inventories || []);
        } catch (err) {
            console.error('Fetch inventories error:', err);
        }
    }, [selectedGuild]);

    useEffect(() => {
        fetchItems();
        fetchStats();
    }, [fetchItems, fetchStats]);

    useEffect(() => {
        if (activeTab === 'inventories') {
            fetchInventories();
        }
    }, [activeTab, fetchInventories]);

    // Reset form
    const resetForm = () => {
        setItemForm({
            name: '',
            description: '',
            price: 100,
            icon: '🔹',
            stockRemaining: -1,
            inventory: true,
            usable: false,
            sellable: true,
            tradable: true,
            roleRequired: '',
            roleGiven: '',
            roleRemoved: '',
            requiredBalance: 0,
            usageMessage: '',
            category: 'general'
        });
        setEditingItem(null);
    };

    // Open create modal
    const openCreateModal = () => {
        resetForm();
        setShowItemModal(true);
    };

    // Open edit modal
    const openEditModal = (item) => {
        setItemForm({
            name: item.name,
            description: item.description || '',
            price: item.price,
            icon: item.icon || '🔹',
            stockRemaining: item.stockRemaining,
            inventory: item.inventory,
            usable: item.usable,
            sellable: item.sellable,
            tradable: item.tradable,
            roleRequired: item.roleRequired || '',
            roleGiven: item.roleGiven || '',
            roleRemoved: item.roleRemoved || '',
            requiredBalance: item.requiredBalance || 0,
            usageMessage: item.usageMessage || '',
            category: item.category || 'general'
        });
        setEditingItem(item);
        setShowItemModal(true);
    };

    // Save item (create or update)
    const saveItem = async () => {
        if (!selectedGuild) return;
        if (!itemForm.name.trim()) return;
        
        setSaving(true);
        setError(null);
        
        try {
            const url = editingItem
                ? `/api/admin/shop/${selectedGuild.id}/item/${encodeURIComponent(editingItem.name)}`
                : `/api/admin/shop/${selectedGuild.id}/item`;
            
            const method = editingItem ? 'PUT' : 'POST';
            
            // Clean the form data - remove empty strings for optional fields
            const cleanedForm = {
                name: itemForm.name.trim(),
                description: itemForm.description || 'No description',
                price: Number(itemForm.price) || 0,
                icon: itemForm.icon || '🔹',
                stockRemaining: Number(itemForm.stockRemaining),
                inventory: Boolean(itemForm.inventory),
                usable: Boolean(itemForm.usable),
                sellable: Boolean(itemForm.sellable),
                tradable: Boolean(itemForm.tradable),
                requiredBalance: Number(itemForm.requiredBalance) || 0,
            };
            
            // Only include optional string fields if they have values
            if (itemForm.roleRequired) cleanedForm.roleRequired = itemForm.roleRequired;
            if (itemForm.roleGiven) cleanedForm.roleGiven = itemForm.roleGiven;
            if (itemForm.roleRemoved) cleanedForm.roleRemoved = itemForm.roleRemoved;
            if (itemForm.usageMessage) cleanedForm.usageMessage = itemForm.usageMessage;
            
            const res = await fetch(url, {
                method,
                credentials: 'include',
                headers: {
                    'Content-Type': 'application/json',
                    'X-CSRF-Token': csrfToken
                },
                body: JSON.stringify(cleanedForm)
            });
            
            if (!res.ok) {
                let errorMsg = 'Failed to save item';
                try {
                    const data = await res.json();
                    errorMsg = data.error || data.details?.map(d => d.message).join(', ') || errorMsg;
                } catch (e) {
                    errorMsg = `Server error (${res.status})`;
                }
                throw new Error(errorMsg);
            }
            
            setSuccess(editingItem ? 'Item updated successfully!' : 'Item created successfully!');
            setTimeout(() => setSuccess(null), 3000);
            
            setShowItemModal(false);
            resetForm();
            fetchItems();
            fetchStats();
        } catch (err) {
            console.error('Save item error:', err);
            setError(err.message);
        } finally {
            setSaving(false);
        }
    };

    // Delete item
    const deleteItem = async (itemName) => {
        if (!selectedGuild) return;
        if (!confirm(`Delete "${itemName}"? This cannot be undone.`)) return;
        
        try {
            const res = await fetch(
                `/api/admin/shop/${selectedGuild.id}/item/${encodeURIComponent(itemName)}`,
                {
                    method: 'DELETE',
                    credentials: 'include',
                    headers: { 'X-CSRF-Token': csrfToken }
                }
            );
            
            if (!res.ok) {
                const data = await res.json();
                throw new Error(data.error || 'Failed to delete item');
            }
            
            setSuccess('Item deleted successfully!');
            setTimeout(() => setSuccess(null), 3000);
            fetchItems();
            fetchStats();
        } catch (err) {
            console.error('Delete item error:', err);
            setError(err.message);
        }
    };

    // Update stock
    const updateStock = async (itemName, newStock) => {
        if (!selectedGuild) return;
        
        try {
            const res = await fetch(
                `/api/admin/shop/${selectedGuild.id}/item/${encodeURIComponent(itemName)}/stock`,
                {
                    method: 'PATCH',
                    credentials: 'include',
                    headers: {
                        'Content-Type': 'application/json',
                        'X-CSRF-Token': csrfToken
                    },
                    body: JSON.stringify({ stockRemaining: newStock })
                }
            );
            
            if (!res.ok) throw new Error('Failed to update stock');
            
            fetchItems();
        } catch (err) {
            console.error('Update stock error:', err);
            setError(err.message);
        }
    };

    // Render no guild selected
    if (!selectedGuild) {
        return (
            <div className="shop-management">
                <div className="no-guild">
                    <div className="no-guild-icon">🛒</div>
                    <h2>Select a Server</h2>
                    <p>Choose a server from the sidebar to manage its shop.</p>
                </div>
            </div>
        );
    }

    return (
        <div className="shop-management">
            {/* Header */}
            <header className="page-header">
                <div className="header-content">
                    <h1>🛒 Shop Management</h1>
                    <p>Manage shop items, inventories, and trades for {selectedGuild.name}</p>
                </div>
                <button className="btn-primary" onClick={openCreateModal}>
                    ➕ Add Item
                </button>
            </header>

            {/* Messages */}
            {error && <div className="alert alert-error">{error}</div>}
            {success && <div className="alert alert-success">{success}</div>}

            {/* Stats Bar */}
            {stats && (
                <div className="stats-bar">
                    <div className="stat-card">
                        <span className="stat-icon">📦</span>
                        <div className="stat-info">
                            <span className="stat-value">{stats.totalItems || 0}</span>
                            <span className="stat-label">Total Items</span>
                        </div>
                    </div>
                    <div className="stat-card">
                        <span className="stat-icon">⚠️</span>
                        <div className="stat-info">
                            <span className="stat-value">{stats.outOfStock || 0}</span>
                            <span className="stat-label">Out of Stock</span>
                        </div>
                    </div>
                    <div className="stat-card">
                        <span className="stat-icon">👥</span>
                        <div className="stat-info">
                            <span className="stat-value">{stats.usersWithItems || 0}</span>
                            <span className="stat-label">Users with Items</span>
                        </div>
                    </div>
                    <div className="stat-card">
                        <span className="stat-icon">🔄</span>
                        <div className="stat-info">
                            <span className="stat-value">{stats.activeTrades || 0}</span>
                            <span className="stat-label">Active Trades</span>
                        </div>
                    </div>
                </div>
            )}

            {/* Tabs */}
            <div className="tabs">
                <button 
                    className={`tab ${activeTab === 'items' ? 'active' : ''}`}
                    onClick={() => setActiveTab('items')}
                >
                    📦 Items
                </button>
                <button 
                    className={`tab ${activeTab === 'inventories' ? 'active' : ''}`}
                    onClick={() => setActiveTab('inventories')}
                >
                    🎒 Inventories
                </button>
            </div>

            {/* Items Tab */}
            {activeTab === 'items' && (
                <div className="items-section">
                    {/* Search */}
                    <div className="search-bar">
                        <input
                            type="text"
                            placeholder="Search items..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                        />
                    </div>

                    {/* Items Grid */}
                    {loading ? (
                        <div className="loading">
                            <div className="spinner"></div>
                            <p>Loading items...</p>
                        </div>
                    ) : items.length === 0 ? (
                        <div className="empty-state">
                            <div className="empty-icon">🛍️</div>
                            <h3>No Items Yet</h3>
                            <p>Create your first shop item to get started!</p>
                            <button className="btn-primary" onClick={openCreateModal}>
                                ➕ Add Item
                            </button>
                        </div>
                    ) : (
                        <div className="items-grid">
                            {items.map((item) => (
                                <div key={item._id} className="item-card">
                                    <div className="item-header">
                                        <span className="item-icon">{item.icon}</span>
                                        <div className="item-title">
                                            <h3>{item.name}</h3>
                                            <span className="item-category">{item.category}</span>
                                        </div>
                                        <span className="item-price">${item.price.toLocaleString()}</span>
                                    </div>
                                    
                                    <p className="item-description">{item.description}</p>
                                    
                                    <div className="item-flags">
                                        {item.inventory && <span className="flag" title="Goes to inventory">📦</span>}
                                        {item.usable && <span className="flag" title="Usable">🔧</span>}
                                        {item.sellable && <span className="flag" title="Sellable">💰</span>}
                                        {item.tradable && <span className="flag" title="Tradable">🔄</span>}
                                    </div>
                                    
                                    <div className="item-stock">
                                        <label>Stock:</label>
                                        <select
                                            value={item.stockRemaining}
                                            onChange={(e) => updateStock(item.name, parseInt(e.target.value))}
                                        >
                                            <option value={-1}>∞ Unlimited</option>
                                            <option value={0}>0 (Out of Stock)</option>
                                            <option value={1}>1</option>
                                            <option value={5}>5</option>
                                            <option value={10}>10</option>
                                            <option value={25}>25</option>
                                            <option value={50}>50</option>
                                            <option value={100}>100</option>
                                        </select>
                                    </div>
                                    
                                    <div className="item-actions">
                                        <button 
                                            className="btn-secondary"
                                            onClick={() => openEditModal(item)}
                                        >
                                            ✏️ Edit
                                        </button>
                                        <button 
                                            className="btn-danger"
                                            onClick={() => deleteItem(item.name)}
                                        >
                                            🗑️ Delete
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            )}

            {/* Inventories Tab */}
            {activeTab === 'inventories' && (
                <div className="inventories-section">
                    <div className="section-header">
                        <h3>User Inventories</h3>
                    </div>

                    {inventories.length === 0 ? (
                        <div className="empty-state">
                            <div className="empty-icon">🎒</div>
                            <h3>No Inventories</h3>
                            <p>No users have items in their inventory yet.</p>
                        </div>
                    ) : (
                        <div className="inventories-list">
                            {inventories.map((inv) => (
                                <div key={inv._id} className="inventory-card">
                                    <div className="inventory-header">
                                        <span className="user-id">User: {inv.discordId}</span>
                                        <span className="item-count">{inv.items.length} items</span>
                                    </div>
                                    <div className="inventory-items">
                                        {inv.items.map((item, idx) => (
                                            <span key={idx} className="inv-item">
                                                {item.name} x{item.quantity}
                                            </span>
                                        ))}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            )}

            {/* Item Modal */}
            {showItemModal && (
                <div className="modal-overlay" onClick={() => setShowItemModal(false)}>
                    <div className="modal" onClick={(e) => e.stopPropagation()}>
                        <div className="modal-header">
                            <h2>{editingItem ? 'Edit Item' : 'Create New Item'}</h2>
                            <button className="close-btn" onClick={() => setShowItemModal(false)}>×</button>
                        </div>
                        
                        <div className="modal-body">
                            <div className="form-grid">
                                {/* Basic Info */}
                                <div className="form-group">
                                    <label>Name *</label>
                                    <input
                                        type="text"
                                        value={itemForm.name}
                                        onChange={(e) => setItemForm({ ...itemForm, name: e.target.value })}
                                        placeholder="Healing Potion"
                                        disabled={!!editingItem}
                                    />
                                </div>
                                
                                <div className="form-group">
                                    <label>Icon</label>
                                    <input
                                        type="text"
                                        value={itemForm.icon}
                                        onChange={(e) => setItemForm({ ...itemForm, icon: e.target.value })}
                                        placeholder="🔹"
                                        maxLength={10}
                                    />
                                </div>
                                
                                <div className="form-group full-width">
                                    <label>Description</label>
                                    <textarea
                                        value={itemForm.description}
                                        onChange={(e) => setItemForm({ ...itemForm, description: e.target.value })}
                                        placeholder="A magical potion that restores HP"
                                        rows={2}
                                    />
                                </div>
                                
                                <div className="form-group">
                                    <label>Price *</label>
                                    <input
                                        type="number"
                                        value={itemForm.price}
                                        onChange={(e) => setItemForm({ ...itemForm, price: parseInt(e.target.value) || 0 })}
                                        min={0}
                                    />
                                </div>
                                
                                <div className="form-group">
                                    <label>Stock (-1 = unlimited)</label>
                                    <input
                                        type="number"
                                        value={itemForm.stockRemaining}
                                        onChange={(e) => setItemForm({ ...itemForm, stockRemaining: parseInt(e.target.value) })}
                                        min={-1}
                                    />
                                </div>
                                
                                <div className="form-group">
                                    <label>Required Balance</label>
                                    <input
                                        type="number"
                                        value={itemForm.requiredBalance}
                                        onChange={(e) => setItemForm({ ...itemForm, requiredBalance: parseInt(e.target.value) || 0 })}
                                        min={0}
                                    />
                                </div>
                                
                                {/* Behavior Flags */}
                                <div className="form-group full-width">
                                    <label>Behavior</label>
                                    <div className="checkbox-group">
                                        <label className="checkbox">
                                            <input
                                                type="checkbox"
                                                checked={itemForm.inventory}
                                                onChange={(e) => setItemForm({ ...itemForm, inventory: e.target.checked })}
                                            />
                                            <span>📦 Goes to Inventory</span>
                                        </label>
                                        <label className="checkbox">
                                            <input
                                                type="checkbox"
                                                checked={itemForm.usable}
                                                onChange={(e) => setItemForm({ ...itemForm, usable: e.target.checked })}
                                            />
                                            <span>🔧 Usable</span>
                                        </label>
                                        <label className="checkbox">
                                            <input
                                                type="checkbox"
                                                checked={itemForm.sellable}
                                                onChange={(e) => setItemForm({ ...itemForm, sellable: e.target.checked })}
                                            />
                                            <span>💰 Sellable</span>
                                        </label>
                                        <label className="checkbox">
                                            <input
                                                type="checkbox"
                                                checked={itemForm.tradable}
                                                onChange={(e) => setItemForm({ ...itemForm, tradable: e.target.checked })}
                                            />
                                            <span>🔄 Tradable</span>
                                        </label>
                                    </div>
                                </div>
                                
                                {/* Role Settings */}
                                <div className="form-group">
                                    <label>Role Required (ID)</label>
                                    <input
                                        type="text"
                                        value={itemForm.roleRequired}
                                        onChange={(e) => setItemForm({ ...itemForm, roleRequired: e.target.value })}
                                        placeholder="Role ID to buy"
                                    />
                                </div>
                                
                                <div className="form-group">
                                    <label>Role Given (ID)</label>
                                    <input
                                        type="text"
                                        value={itemForm.roleGiven}
                                        onChange={(e) => setItemForm({ ...itemForm, roleGiven: e.target.value })}
                                        placeholder="Role ID to grant"
                                    />
                                </div>
                                
                                <div className="form-group">
                                    <label>Role Removed (ID)</label>
                                    <input
                                        type="text"
                                        value={itemForm.roleRemoved}
                                        onChange={(e) => setItemForm({ ...itemForm, roleRemoved: e.target.value })}
                                        placeholder="Role ID to remove"
                                    />
                                </div>
                                
                                <div className="form-group full-width">
                                    <label>Usage Message</label>
                                    <textarea
                                        value={itemForm.usageMessage}
                                        onChange={(e) => setItemForm({ ...itemForm, usageMessage: e.target.value })}
                                        placeholder="Message shown when item is used"
                                        rows={2}
                                    />
                                </div>
                            </div>
                        </div>
                        
                        {error && (
                            <div className="modal-error" style={{ padding: '0 1.5rem', color: '#ff6b6b', fontSize: '0.9rem' }}>
                                ⚠️ {error}
                            </div>
                        )}
                        
                        <div className="modal-footer">
                            <button className="btn-secondary" onClick={() => setShowItemModal(false)}>
                                Cancel
                            </button>
                            <button 
                                className="btn-primary" 
                                onClick={saveItem}
                                disabled={saving || !itemForm.name.trim()}
                            >
                                {saving ? 'Saving...' : (editingItem ? 'Update Item' : 'Create Item')}
                            </button>
                        </div>
                    </div>
                </div>
            )}

        </div>
    );
}

export default ShopManagement;
