import React, { useState, useEffect } from 'react';
import { Plus, Users, UserPlus, Trash2, Calendar, Edit2, MessageSquare, CheckSquare } from 'lucide-react';
import TaskDetailModal from './TaskDetailModal';
import { API_BASE } from '../config';

export default function Board({ token, user, projectId, socket }) {
  const [boardData, setBoardData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  
  // Modals / Dropdowns
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [inviteError, setInviteError] = useState('');
  const [activeTaskId, setActiveTaskId] = useState(null);

  const [showAddColumn, setShowAddColumn] = useState(false);
  const [newColumnName, setNewColumnName] = useState('');

  const [addTaskColumnId, setAddTaskColumnId] = useState(null); // columnId when adding task
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskDesc, setNewTaskDesc] = useState('');
  const [newTaskPriority, setNewTaskPriority] = useState('medium');
  const [newTaskDueDate, setNewTaskDueDate] = useState('');

  // Fetch Board Details
  const fetchBoard = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/projects/${projectId}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok) {
        setBoardData(data);
      } else {
        setError(data.error || 'Failed to fetch board data');
      }
    } catch (err) {
      setError('Connection error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBoard();
  }, [projectId]);

  // WebSocket Live Updates Integration
  useEffect(() => {
    if (!socket || !projectId) return;

    // Join/Subscribe to project WS room
    const joinMsg = JSON.stringify({ type: 'subscribe', projectId });
    socket.send(joinMsg);

    const handleWsMessage = (e) => {
      try {
        const payload = JSON.parse(e.data);
        if (payload.type === 'project_refresh' && String(payload.projectId) === String(projectId)) {
          // Re-fetch board data on broadcasted updates
          fetchBoard();
        }
      } catch (err) {
        console.error(err);
      }
    };

    socket.addEventListener('message', handleWsMessage);

    return () => {
      // Leave/Unsubscribe
      if (socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ type: 'unsubscribe', projectId }));
      }
      socket.removeEventListener('message', handleWsMessage);
    };
  }, [socket, projectId]);

  // Drag and Drop implementation
  const handleDragStart = (e, taskId) => {
    e.dataTransfer.setData('text/plain', taskId);
    e.currentTarget.style.opacity = '0.5';
  };

  const handleDragEnd = (e) => {
    e.currentTarget.style.opacity = '1';
  };

  const handleDragOver = (e) => {
    e.preventDefault();
  };

  const handleDrop = async (e, targetColumnId) => {
    e.preventDefault();
    const taskId = e.dataTransfer.getData('text/plain');
    if (!taskId) return;

    // Find the task we are dragging
    const draggedTask = boardData.tasks.find(t => String(t.id) === String(taskId));
    if (!draggedTask) return;

    // If dropped in the same column, do nothing (or reorder if needed)
    if (draggedTask.column_id === targetColumnId) return;

    // Get current position at the end of target column
    const targetColumnTasks = boardData.tasks.filter(t => t.column_id === targetColumnId);
    const newPosition = targetColumnTasks.length;

    // Optimistically update frontend state for snappy feel
    const updatedTasks = boardData.tasks.map(t => {
      if (String(t.id) === String(taskId)) {
        return { ...t, column_id: targetColumnId, position: newPosition };
      }
      return t;
    });
    setBoardData(prev => ({ ...prev, tasks: updatedTasks }));

    // API save
    try {
      const res = await fetch(`${API_BASE}/api/tasks/${taskId}/move`, {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ targetColumnId, newPosition })
      });
      if (!res.ok) {
        // Rollback state if server fails
        fetchBoard();
      }
    } catch (err) {
      fetchBoard();
    }
  };

  // Add Column
  const handleAddColumnSubmit = async (e) => {
    e.preventDefault();
    if (!newColumnName.trim()) return;

    try {
      const res = await fetch(`${API_BASE}/api/projects/${projectId}/columns`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ name: newColumnName })
      });
      if (res.ok) {
        setNewColumnName('');
        setShowAddColumn(false);
        fetchBoard(); // WS will broadcast, but local refresh is safe
      }
    } catch (err) {
      console.error(err);
    }
  };

  // Delete Column
  const handleDeleteColumn = async (columnId) => {
    if (!confirm('Are you sure you want to delete this list and all its cards?')) return;

    try {
      const res = await fetch(`${API_BASE}/api/columns/${columnId}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        fetchBoard();
      }
    } catch (err) {
      console.error(err);
    }
  };

  // Add Task
  const handleAddTaskSubmit = async (e) => {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;

    try {
      const res = await fetch(`${API_BASE}/api/projects/${projectId}/tasks`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          columnId: addTaskColumnId,
          title: newTaskTitle,
          description: newTaskDesc,
          priority: newTaskPriority,
          due_date: newTaskDueDate
        })
      });
      if (res.ok) {
        setNewTaskTitle('');
        setNewTaskDesc('');
        setNewTaskPriority('medium');
        setNewTaskDueDate('');
        setAddTaskColumnId(null);
        fetchBoard();
      }
    } catch (err) {
      console.error(err);
    }
  };

  // Invite User Search
  const handleSearchUsers = async (val) => {
    setSearchQuery(val);
    if (!val.trim()) {
      setSearchResults([]);
      return;
    }

    try {
      const res = await fetch(`${API_BASE}/api/users/search?query=${val}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok) {
        setSearchResults(data);
      }
    } catch (err) {
      console.error(err);
    }
  };

  // Add Member Project API
  const handleAddMember = async (userId) => {
    setInviteError('');
    try {
      const res = await fetch(`${API_BASE}/api/projects/${projectId}/members`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ userIdOrEmail: userId })
      });
      const data = await res.json();
      if (res.ok) {
        setSearchQuery('');
        setSearchResults([]);
        setShowInviteModal(false);
        fetchBoard();
      } else {
        setInviteError(data.error || 'Failed to add member');
      }
    } catch (err) {
      setInviteError('Connection error');
    }
  };

  if (loading) return <div style={{ padding: '40px', color: '#9ca3af', textAlign: 'center' }}>Loading project board...</div>;
  if (error) return <div style={{ padding: '40px', color: '#ef4444', textAlign: 'center' }}>{error}</div>;
  if (!boardData) return null;

  const { project, members, columns, tasks } = boardData;

  return (
    <div className="board-container">
      {/* Board Header */}
      <div className="board-header">
        <div className="board-title-desc">
          <h2 className="board-title">{project.name}</h2>
          <p className="board-desc">{project.description || 'No description'}</p>
        </div>

        <div className="board-members-invite">
          <div className="board-members-list">
            {members.map(member => (
              <div 
                key={member.id} 
                className="board-member-avatar"
                style={{ backgroundColor: member.avatar_color || '#6366f1' }}
                title={`${member.username} (${member.role})`}
              >
                {member.username.substring(0, 2).toUpperCase()}
              </div>
            ))}
          </div>

          <button className="btn btn-secondary btn-sm" onClick={() => setShowInviteModal(true)}>
            <UserPlus size={16} /> Share
          </button>
        </div>
      </div>

      {/* Board Content (Columns Scroll) */}
      <div className="board-columns-scroll">
        {columns.map(column => {
          const columnTasks = tasks.filter(t => t.column_id === column.id);

          return (
            <div 
              key={column.id} 
              className="board-column"
              onDragOver={handleDragOver}
              onDrop={(e) => handleDrop(e, column.id)}
            >
              {/* Column Header */}
              <div className="column-header">
                <div className="column-title">
                  {column.name}
                  <span className="column-card-count">{columnTasks.length}</span>
                </div>
                <div className="column-actions">
                  <button className="icon-btn" onClick={() => handleDeleteColumn(column.id)}>
                    <Trash2 size={14} style={{ color: '#ef4444' }} />
                  </button>
                </div>
              </div>

              {/* Column Cards */}
              <div className="column-cards-list">
                {columnTasks.map(task => (
                  <div 
                    key={task.id} 
                    className="task-card glass-panel-interactive"
                    draggable
                    onDragStart={(e) => handleDragStart(e, task.id)}
                    onDragEnd={handleDragEnd}
                    onClick={() => setActiveTaskId(task.id)}
                  >
                    <div 
                      className={`task-priority-badge priority-${task.priority}`}
                    >
                      {task.priority}
                    </div>
                    
                    <div className="task-card-title">{task.title}</div>
                    
                    {task.description && (
                      <p className="task-card-desc">{task.description}</p>
                    )}

                    <div className="task-card-footer">
                      <div className="task-card-meta">
                        {task.due_date && (
                          <div className={`task-due-date ${new Date(task.due_date) < new Date() ? 'overdue' : ''}`}>
                            <Calendar size={12} />
                            <span>{new Date(task.due_date).toLocaleDateString(undefined, {month: 'short', day: 'numeric'})}</span>
                          </div>
                        )}
                      </div>

                      <div style={{ display: 'flex', gap: '-6px', alignItems: 'center' }}>
                        {task.assignees && task.assignees.map(a => (
                          <div 
                            key={a.user_id} 
                            style={{ 
                              backgroundColor: a.avatar_color || '#6366f1',
                              width: '20px',
                              height: '20px',
                              borderRadius: '50%',
                              fontSize: '8px',
                              fontWeight: 700,
                              color: '#fff',
                              display: 'flex',
                              alignItems: 'center',
                              justifycontent: 'center',
                              border: '1px solid #111827',
                              marginLeft: '-4px',
                              justifyContent: 'center'
                            }}
                            title={a.username}
                          >
                            {a.username.substring(0, 2).toUpperCase()}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                ))}

                {/* Add Card Form inline */}
                {addTaskColumnId === column.id ? (
                  <form onSubmit={handleAddTaskSubmit} className="glass-panel" style={{ padding: '12px', borderRadius: '8px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    <input 
                      type="text" 
                      className="form-input" 
                      placeholder="Card Title" 
                      value={newTaskTitle}
                      onChange={(e) => setNewTaskTitle(e.target.value)}
                      required 
                      autoFocus
                      style={{ fontSize: '13px', padding: '8px' }}
                    />
                    <textarea 
                      className="form-input" 
                      placeholder="Description (Optional)" 
                      value={newTaskDesc}
                      onChange={(e) => setNewTaskDesc(e.target.value)}
                      style={{ fontSize: '12px', padding: '8px', minHeight: '40px', resize: 'vertical' }}
                    />
                    
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <select 
                        className="form-input" 
                        value={newTaskPriority}
                        onChange={(e) => setNewTaskPriority(e.target.value)}
                        style={{ fontSize: '11px', padding: '4px', flex: 1 }}
                      >
                        <option value="low">Low</option>
                        <option value="medium">Medium</option>
                        <option value="high">High</option>
                        <option value="urgent">Urgent</option>
                      </select>

                      <input 
                        type="date" 
                        className="form-input" 
                        value={newTaskDueDate}
                        onChange={(e) => setNewTaskDueDate(e.target.value)}
                        style={{ fontSize: '11px', padding: '4px', flex: 1.2 }}
                      />
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '4px' }}>
                      <button type="button" className="btn btn-secondary btn-sm" style={{ padding: '4px 8px', fontSize: '11px' }} onClick={() => setAddTaskColumnId(null)}>
                        Cancel
                      </button>
                      <button type="submit" className="btn btn-primary btn-sm" style={{ padding: '4px 8px', fontSize: '11px' }}>
                        Add
                      </button>
                    </div>
                  </form>
                ) : (
                  <button 
                    className="add-column-trigger" 
                    onClick={() => {
                      setAddTaskColumnId(column.id);
                      setNewTaskTitle('');
                    }}
                    style={{ background: 'transparent', border: '1px dashed var(--glass-border)', padding: '10px' }}
                  >
                    <Plus size={14} /> Add Card
                  </button>
                )}
              </div>
            </div>
          );
        })}

        {/* Add Column Box */}
        {showAddColumn ? (
          <form onSubmit={handleAddColumnSubmit} className="add-column-card glass-panel">
            <input 
              type="text" 
              className="form-input" 
              placeholder="List Title (e.g. In Review)" 
              value={newColumnName}
              onChange={(e) => setNewColumnName(e.target.value)}
              required
              autoFocus
            />
            <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowAddColumn(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary btn-sm">
                Add List
              </button>
            </div>
          </form>
        ) : (
          <button className="add-column-card add-column-trigger glass-panel" onClick={() => setShowAddColumn(true)}>
            <Plus size={16} /> Add List
          </button>
        )}
      </div>

      {/* Invite Member Modal */}
      {showInviteModal && (
        <div className="modal-overlay" onClick={() => setShowInviteModal(false)}>
          <div className="modal-content glass-panel" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">Invite Member</h2>
              <button className="icon-btn" onClick={() => setShowInviteModal(false)}>✕</button>
            </div>

            {inviteError && (
              <div style={{
                background: 'rgba(239, 68, 68, 0.1)',
                border: '1px solid rgba(239, 68, 68, 0.3)',
                color: '#ef4444',
                padding: '10px',
                borderRadius: '6px',
                fontSize: '12px',
                marginBottom: '16px'
              }}>
                {inviteError}
              </div>
            )}

            <div className="invite-search-container">
              <label className="form-label">Search by username or email</label>
              <input 
                type="text" 
                className="form-input" 
                placeholder="Type member name..."
                value={searchQuery}
                onChange={(e) => handleSearchUsers(e.target.value)}
                style={{ width: '100%' }}
              />

              {searchResults.length > 0 && (
                <div className="invite-results-dropdown glass-panel">
                  {searchResults.map(u => (
                    <div 
                      key={u.id} 
                      className="invite-result-item"
                      onClick={() => handleAddMember(u.id)}
                    >
                      <div 
                        className="user-avatar" 
                        style={{ backgroundColor: u.avatar_color || '#6366f1', width: '28px', height: '28px', fontSize: '11px' }}
                      >
                        {u.username.substring(0, 2).toUpperCase()}
                      </div>
                      <div>
                        <div className="invite-result-username">{u.username}</div>
                        <div className="invite-result-email">{u.email}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="modal-footer" style={{ marginTop: '20px' }}>
              <button className="btn btn-secondary btn-sm" onClick={() => setShowInviteModal(false)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {activeTaskId && (
        <TaskDetailModal 
          token={token}
          user={user}
          taskId={activeTaskId}
          projectMembers={boardData.members}
          socket={socket}
          onClose={() => setActiveTaskId(null)}
          onRefreshBoard={fetchBoard}
        />
      )}
    </div>
  );
}
