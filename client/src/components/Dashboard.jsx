import React, { useState, useEffect } from 'react';
import { Plus, FolderKanban, Users, Trash2 } from 'lucide-react';
import { API_BASE } from '../config';

const COLORS = [
  '#6366f1', // Indigo
  '#a855f7', // Purple
  '#ec4899', // Pink
  '#ef4444', // Red
  '#f59e0b', // Amber
  '#10b981', // Emerald
  '#06b6d4', // Cyan
];

export default function Dashboard({ token, user, onSelectProject }) {
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');
  const [newProjectDesc, setNewProjectDesc] = useState('');
  const [newProjectColor, setNewProjectColor] = useState(COLORS[0]);
  const [createError, setCreateError] = useState('');

  useEffect(() => {
    fetchProjects();
  }, []);

  const fetchProjects = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/projects`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok) {
        setProjects(data);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateProject = async (e) => {
    e.preventDefault();
    setCreateError('');

    if (!newProjectName.trim()) {
      setCreateError('Project name is required');
      return;
    }

    try {
      const res = await fetch(`${API_BASE}/api/projects`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          name: newProjectName,
          description: newProjectDesc,
          bg_color: newProjectColor
        })
      });
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Failed to create project');
      }

      setProjects(prev => [data, ...prev]);
      setShowCreateModal(false);
      setNewProjectName('');
      setNewProjectDesc('');
      setNewProjectColor(COLORS[0]);
      
      // Auto open newly created project board
      onSelectProject(data.id);
    } catch (err) {
      setCreateError(err.message);
    }
  };

  const handleDeleteProject = async (projectId, e) => {
    e.stopPropagation(); // Avoid triggering open project
    if (!confirm('Are you sure you want to delete this project? This will permanently remove all tasks and boards.')) {
      return;
    }

    try {
      const res = await fetch(`${API_BASE}/api/projects/${projectId}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        setProjects(prev => prev.filter(p => p.id !== projectId));
      } else {
        const data = await res.json();
        alert(data.error || 'Failed to delete project');
      }
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="dashboard-container">
      {/* Hero Welcome */}
      <div className="dashboard-hero">
        <div className="hero-text">
          <h1>Welcome, {user?.username || 'Collaborator'}!</h1>
          <p>Here is an overview of your workspaces and group projects.</p>
        </div>
        <button className="btn btn-primary" onClick={() => setShowCreateModal(true)}>
          <Plus size={18} /> Create Project
        </button>
      </div>

      {/* Stats Cards */}
      <div className="dashboard-stats">
        <div className="stat-card glass-panel">
          <div className="stat-icon" style={{ backgroundColor: 'rgba(99, 102, 241, 0.1)', color: '#6366f1' }}>
            <FolderKanban size={24} />
          </div>
          <div className="stat-info">
            <span className="stat-value">{projects.length}</span>
            <span className="stat-label">Projects</span>
          </div>
        </div>

        <div className="stat-card glass-panel">
          <div className="stat-icon" style={{ backgroundColor: 'rgba(16, 185, 129, 0.1)', color: '#10b981' }}>
            <Users size={24} />
          </div>
          <div className="stat-info">
            <span className="stat-value">
              {projects.reduce((acc, p) => acc + (p.member_count || 1), 0)}
            </span>
            <span className="stat-label">Teammates</span>
          </div>
        </div>
      </div>

      {/* Projects List */}
      <div>
        <div className="dashboard-section-header">
          <h2>My Projects</h2>
        </div>

        {loading ? (
          <div style={{ textAlign: 'center', color: '#9ca3af', padding: '40px' }}>Loading projects...</div>
        ) : projects.length === 0 ? (
          <div className="glass-panel" style={{ padding: '60px', textAlign: 'center', borderRadius: '12px' }}>
            <FolderKanban size={48} style={{ color: '#6b7280', marginBottom: '16px' }} />
            <h3 style={{ marginBottom: '8px' }}>No Projects Yet</h3>
            <p style={{ color: '#9ca3af', fontSize: '14px', marginBottom: '24px' }}>
              Create your first workspace to start organizing your boards and tasks.
            </p>
            <button className="btn btn-primary" onClick={() => setShowCreateModal(true)}>
              Create Project
            </button>
          </div>
        ) : (
          <div className="projects-grid">
            {projects.map(project => (
              <div 
                key={project.id} 
                className="project-card glass-panel-interactive"
                style={{ '--project-color': project.bg_color }}
                onClick={() => onSelectProject(project.id)}
              >
                <div className="project-card-header">
                  <div className="project-card-title">{project.name}</div>
                  <div className="project-card-desc">{project.description || 'No description provided.'}</div>
                </div>

                <div className="project-card-footer">
                  <div className="project-member-tags">
                    <span className="project-member-tag">
                      {project.member_count} {project.member_count === 1 ? 'member' : 'members'}
                    </span>
                  </div>

                  {project.owner_id === user.id && (
                    <button 
                      className="icon-btn" 
                      onClick={(e) => handleDeleteProject(project.id, e)}
                      style={{ color: '#ef4444', opacity: 0.8 }}
                      title="Delete Project"
                    >
                      <Trash2 size={16} />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Create Project Modal */}
      {showCreateModal && (
        <div className="modal-overlay" onClick={() => setShowCreateModal(false)}>
          <div className="modal-content glass-panel" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">Create New Project</h2>
              <button className="icon-btn" onClick={() => setShowCreateModal(false)}>✕</button>
            </div>

            {createError && (
              <div style={{
                background: 'rgba(239, 68, 68, 0.1)',
                border: '1px solid rgba(239, 68, 68, 0.3)',
                color: '#ef4444',
                padding: '10px',
                borderRadius: '6px',
                fontSize: '12px',
                marginBottom: '16px'
              }}>
                {createError}
              </div>
            )}

            <form onSubmit={handleCreateProject}>
              <div className="form-group">
                <label className="form-label">Project Name</label>
                <input 
                  type="text" 
                  className="form-input" 
                  placeholder="E.g., Mobile Application Build"
                  value={newProjectName}
                  onChange={(e) => setNewProjectName(e.target.value)}
                  required 
                />
              </div>

              <div className="form-group">
                <label className="form-label">Description</label>
                <textarea 
                  className="form-input" 
                  placeholder="Brief summary of the goals and workflow."
                  value={newProjectDesc}
                  onChange={(e) => setNewProjectDesc(e.target.value)}
                  style={{ minHeight: '80px', resize: 'vertical' }}
                />
              </div>

              <div className="form-group">
                <label className="form-label">Accent Theme Color</label>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '4px' }}>
                  {COLORS.map(color => (
                    <div 
                      key={color} 
                      onClick={() => setNewProjectColor(color)}
                      style={{
                        width: '28px',
                        height: '28px',
                        borderRadius: '50%',
                        backgroundColor: color,
                        cursor: 'pointer',
                        border: newProjectColor === color ? '3px solid #fff' : '1px solid rgba(0,0,0,0.2)',
                        boxShadow: newProjectColor === color ? '0 0 10px rgba(255,255,255,0.4)' : 'none',
                        transition: 'transform 0.1s'
                      }}
                      className="color-dot"
                    />
                  ))}
                </div>
              </div>

              <div className="modal-footer">
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowCreateModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary btn-sm">
                  Create Project
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
