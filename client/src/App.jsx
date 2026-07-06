import React, { useState, useEffect, useRef } from 'react';
import { Kanban, Home, LogOut } from 'lucide-react';
import Auth from './components/Auth';
import Dashboard from './components/Dashboard';
import Board from './components/Board';
import NotificationCenter from './components/NotificationCenter';
import { API_BASE, WS_BASE } from './config';

export default function App() {
  const [token, setToken] = useState(localStorage.getItem('token') || '');
  const [user, setUser] = useState(JSON.parse(localStorage.getItem('user') || 'null'));
  const [currentProjectId, setCurrentProjectId] = useState(null);
  const [projectsList, setProjectsList] = useState([]);
  const [socket, setSocket] = useState(null);
  const socketRef = useRef(null);

  // Initialize WebSockets when token is present
  useEffect(() => {
    if (!token) {
      if (socketRef.current) {
        socketRef.current.close();
        setSocket(null);
      }
      return;
    }

    // Connect to WebSocket server on port 5000
    const ws = new WebSocket(`${WS_BASE}?token=${token}`);
    socketRef.current = ws;

    ws.onopen = () => {
      console.log('Connected to WebSocket server');
      setSocket(ws);
    };

    ws.onclose = () => {
      console.log('Disconnected from WebSocket server');
      setSocket(null);
    };

    ws.onerror = (err) => {
      console.error('WS Error:', err);
    };

    return () => {
      ws.close();
      setSocket(null);
    };
  }, [token]);

  // Fetch projects list for sidebar
  const fetchSidebarProjects = async () => {
    if (!token) return;
    try {
      const res = await fetch(`${API_BASE}/api/projects`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok) {
        setProjectsList(data);
      }
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    fetchSidebarProjects();
  }, [token, currentProjectId]); // Re-fetch on project switch or loading

  // WebSocket message receiver to sync sidebar list
  useEffect(() => {
    if (!socket) return;
    
    const handleWsMessage = (e) => {
      try {
        const payload = JSON.parse(e.data);
        if (payload.type === 'project_refresh') {
          fetchSidebarProjects();
        }
      } catch (err) {
        console.error(err);
      }
    };

    socket.addEventListener('message', handleWsMessage);
    return () => socket.removeEventListener('message', handleWsMessage);
  }, [socket]);

  const handleAuthSuccess = (newToken, newUser) => {
    setToken(newToken);
    setUser(newUser);
  };

  const handleLogout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setToken('');
    setUser(null);
    setCurrentProjectId(null);
  };

  if (!token) {
    return <Auth onAuthSuccess={handleAuthSuccess} />;
  }

  // Get name of active project
  const activeProject = projectsList.find(p => p.id === currentProjectId);

  return (
    <div className="app-layout">
      {/* Sidebar */}
      <aside className="app-sidebar glass-panel">
        <div className="sidebar-brand">
          <Kanban size={24} style={{ color: '#6366f1', marginRight: '10px' }} />
          <span>Project Management Tool</span>
        </div>

        <nav className="sidebar-nav">
          <div 
            className={`sidebar-item ${currentProjectId === null ? 'active' : ''}`}
            onClick={() => setCurrentProjectId(null)}
          >
            <Home size={18} />
            <span>Dashboard</span>
          </div>

          <div className="sidebar-nav-header">My Projects</div>
          
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            {projectsList.map(p => (
              <div 
                key={p.id}
                className={`sidebar-item ${currentProjectId === p.id ? 'active' : ''}`}
                onClick={() => setCurrentProjectId(p.id)}
              >
                <div 
                  className="sidebar-project-indicator" 
                  style={{ backgroundColor: p.bg_color }}
                />
                <span style={{ 
                  whiteSpace: 'nowrap', 
                  overflow: 'hidden', 
                  textOverflow: 'ellipsis', 
                  maxWidth: '170px' 
                }}>
                  {p.name}
                </span>
              </div>
            ))}
          </div>
        </nav>

        <div className="sidebar-footer">
          <div className="user-profile">
            <div 
              className="user-avatar" 
              style={{ backgroundColor: user?.avatar_color || '#6366f1' }}
            >
              {user?.username ? user.username.substring(0, 2).toUpperCase() : '??'}
            </div>
            <div className="user-info">
              <span className="user-name">{user?.username}</span>
              <span className="user-email">{user?.email}</span>
            </div>
          </div>

          <button className="logout-btn" onClick={handleLogout} title="Log Out">
            <LogOut size={18} />
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="app-content">
        <header className="app-header">
          <div className="header-title-area">
            <span className="header-title">
              {currentProjectId === null 
                ? 'Dashboard' 
                : activeProject 
                  ? activeProject.name 
                  : 'Project Board'
              }
            </span>
          </div>

          <div className="header-actions">
            <NotificationCenter socket={socket} token={token} />
          </div>
        </header>

        {/* Content Views */}
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          {currentProjectId === null ? (
            <Dashboard 
              token={token} 
              user={user} 
              onSelectProject={(id) => setCurrentProjectId(id)} 
            />
          ) : (
            <Board 
              token={token} 
              user={user} 
              projectId={currentProjectId} 
              socket={socket}
            />
          )}
        </div>
      </main>
    </div>
  );
}
