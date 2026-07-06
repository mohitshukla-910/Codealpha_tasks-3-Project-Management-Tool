import React, { useState, useEffect, useRef } from 'react';
import { Bell, Check } from 'lucide-react';
import { API_BASE } from '../config';

export default function NotificationCenter({ socket, token }) {
  const [notifications, setNotifications] = useState([]);
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef(null);

  useEffect(() => {
    fetchNotifications();

    // Setup click-outside listener to close dropdown
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Listen to WebSocket push notifications
  useEffect(() => {
    if (!socket) return;

    const handleWsNotification = (e) => {
      try {
        const payload = JSON.parse(e.data);
        if (payload.type === 'notification') {
          // Add notification to state
          setNotifications(prev => [payload.data, ...prev]);
        }
      } catch (err) {
        console.error(err);
      }
    };

    socket.addEventListener('message', handleWsNotification);
    return () => socket.removeEventListener('message', handleWsNotification);
  }, [socket]);

  const fetchNotifications = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/notifications`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok) {
        setNotifications(data);
      }
    } catch (err) {
      console.error('Failed to fetch notifications', err);
    }
  };

  const markAllRead = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/notifications/read`, {
        method: 'PUT',
        headers: { 
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ ids: 'all' })
      });
      if (res.ok) {
        setNotifications(prev => prev.map(n => ({ ...n, is_read: 1 })));
      }
    } catch (err) {
      console.error('Failed to mark read', err);
    }
  };

  const markItemRead = async (id) => {
    try {
      const res = await fetch(`${API_BASE}/api/notifications/read`, {
        method: 'PUT',
        headers: { 
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ ids: [id] })
      });
      if (res.ok) {
        setNotifications(prev => prev.map(n => n.id === id ? { ...n, is_read: 1 } : n));
      }
    } catch (err) {
      console.error(err);
    }
  };

  const unreadCount = notifications.filter(n => !n.is_read).length;

  return (
    <div className="notification-bell-container" ref={dropdownRef}>
      <button className="icon-btn" onClick={() => setIsOpen(!isOpen)} style={{ position: 'relative' }}>
        <Bell size={20} />
        {unreadCount > 0 && <span className="notification-badge">{unreadCount}</span>}
      </button>

      {isOpen && (
        <div className="notification-dropdown glass-panel">
          <div className="notification-dropdown-header">
            <h3>Notifications</h3>
            {unreadCount > 0 && (
              <button 
                onClick={markAllRead} 
                style={{ 
                  background: 'transparent', 
                  border: 'none', 
                  color: '#6366f1', 
                  fontSize: '12px', 
                  cursor: 'pointer',
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px'
                }}
              >
                <Check size={14} /> Mark all read
              </button>
            )}
          </div>

          <div className="notification-list">
            {notifications.length === 0 ? (
              <div className="notification-empty">You have no notifications</div>
            ) : (
              notifications.map(item => (
                <div 
                  key={item.id} 
                  className={`notification-item ${!item.is_read ? 'unread' : ''}`}
                  onClick={() => !item.is_read && markItemRead(item.id)}
                >
                  <div 
                    className="user-avatar" 
                    style={{ backgroundColor: item.sender_color || '#6366f1', width: '32px', height: '32px', fontSize: '12px' }}
                  >
                    {item.sender_name ? item.sender_name.substring(0, 2).toUpperCase() : '??'}
                  </div>
                  <div style={{ flex: 1 }}>
                    <div className="notification-message">
                      <strong>{item.sender_name}</strong> {item.message}
                    </div>
                    <div className="notification-time">
                      {new Date(item.created_at).toLocaleString()}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
