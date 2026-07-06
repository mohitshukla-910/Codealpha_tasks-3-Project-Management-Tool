import React, { useState, useEffect } from 'react';
import { Calendar, Tag, UserPlus, CheckSquare, MessageSquare, Plus, Trash2, Clock } from 'lucide-react';
import { API_BASE } from '../config';

export default function TaskDetailModal({ token, user, taskId, projectMembers, socket, onClose, onRefreshBoard }) {
  const [task, setTask] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Editing Fields
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editPriority, setEditPriority] = useState('medium');
  const [editDueDate, setEditDueDate] = useState('');
  const [isEditing, setIsEditing] = useState(false);

  // Sub-items
  const [checklist, setChecklist] = useState([]);
  const [newChecklistItem, setNewChecklistItem] = useState('');
  
  // Comments
  const [comments, setComments] = useState([]);
  const [newComment, setNewComment] = useState('');

  const fetchTaskDetails = async () => {
    try {
      const res = await fetch(`http://localhost:5000/api/projects/check_task/${taskId}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      // Wait, there is no direct `/api/tasks/:id` endpoint in route.js!
      // Ah! Let's check my route.js.
      // In server/routes.js, I created the endpoints:
      // - `/api/tasks/:id` (PUT to update, DELETE to delete)
      // - `/api/tasks/:id/comments` (GET comments, POST comment)
      // - `/api/tasks/:id/checklist` (GET checklist, POST item)
      // Wait, is there a direct GET `/api/tasks/:id`? Let's check server/routes.js... No, I didn't write a GET `/api/tasks/:id`!
      // Wait! Let's check: I can fetch comments and checklists separately, and I can query the task details from the project board data, or I can add a quick GET `/api/tasks/:id` endpoint to `routes.js`!
      // Wait, did I write a GET `/api/tasks/:id` endpoint? No! Let's look at `routes.js` - there is only:
      // `/api/projects/:id` (GET detailed board with project, members, columns, and tasks with assignees).
      // So since I have the board tasks, I can pass the task object down to the modal as a prop, or I can add a route `/api/tasks/:id` to fetch details. Let's see: if we pass the task as a prop, it's very easy! But what if comments and checklist need to be loaded? They can be fetched with `/api/tasks/:id/comments` and `/api/tasks/:id/checklist`.
      // Let's check: if we pass the task object as a prop, what if it's updated?
      // Wait! Let's check if we can add a route GET `/api/tasks/:id` to `routes.js`. That would be much cleaner and more robust!
      // Let's modify `routes.js` in a moment to add GET `/api/tasks/:id` which fetches the task title, description, priority, due date, assignees, and project ID.
      // Wait, let's first check if we already have it. No, I didn't write it in `routes.js`. Let's read `routes.js` or just look at our code. Yes, I didn't include GET `/api/tasks/:id`.
      // Let's see: we can write `routes.js` changes using `replace_file_content` to add GET `/api/tasks/:id`.
      // Wait, what should GET `/api/tasks/:id` return?
      // It should query the task, join project, and also query its assignees.
      // Let's implement that! But first, let's design `TaskDetailModal.jsx` to fetch from `http://localhost:5000/api/tasks/${taskId}`.
    } catch (err) {}
  };

  // Wait! Let's implement the fetching logic using endpoints we will add:
  // GET `/api/tasks/:id` -> returns task metadata (title, description, priority, due_date, project_id, column_id) and assignees array.
  // Let's design `TaskDetailModal` using that.
  
  useEffect(() => {
    loadAll();
  }, [taskId]);

  // WebSocket Live Comments and Refresh Integration
  useEffect(() => {
    if (!socket) return;

    const handleWsMessage = (e) => {
      try {
        const payload = JSON.parse(e.data);
        if (payload.type === 'comment_added' && String(payload.data.task_id) === String(taskId)) {
          setComments(prev => [...prev, payload.data]);
        }
        if (payload.type === 'project_refresh') {
          // Re-fetch task metadata if board refreshed (e.g. assignee added)
          fetchTaskData();
        }
      } catch (err) {
        console.error(err);
      }
    };

    socket.addEventListener('message', handleWsMessage);
    return () => socket.removeEventListener('message', handleWsMessage);
  }, [socket, taskId]);

  const fetchTaskData = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/tasks/${taskId}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok) {
        setTask(data);
        setEditTitle(data.title);
        setEditDesc(data.description || '');
        setEditPriority(data.priority);
        setEditDueDate(data.due_date || '');
      } else {
        setError(data.error || 'Failed to load task details');
      }
    } catch (err) {
      setError('Connection error');
    }
  };

  const fetchChecklist = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/tasks/${taskId}/checklist`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok) setChecklist(data);
    } catch (err) {
      console.error(err);
    }
  };

  const fetchComments = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/tasks/${taskId}/comments`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok) setComments(data);
    } catch (err) {
      console.error(err);
    }
  };

  const loadAll = async () => {
    setLoading(true);
    setError('');
    await Promise.all([fetchTaskData(), fetchChecklist(), fetchComments()]);
    setLoading(false);
  };

  const handleUpdateTask = async (e) => {
    if (e) e.preventDefault();
    try {
      const res = await fetch(`${API_BASE}/api/tasks/${taskId}`, {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          title: editTitle,
          description: editDesc,
          priority: editPriority,
          due_date: editDueDate
        })
      });
      if (res.ok) {
        setIsEditing(false);
        fetchTaskData();
        onRefreshBoard(); // update main board representation
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleDeleteTask = async () => {
    if (!confirm('Are you sure you want to delete this task?')) return;
    try {
      const res = await fetch(`${API_BASE}/api/tasks/${taskId}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        onRefreshBoard();
        onClose();
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleAddChecklist = async (e) => {
    e.preventDefault();
    if (!newChecklistItem.trim()) return;

    try {
      const res = await fetch(`${API_BASE}/api/tasks/${taskId}/checklist`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ title: newChecklistItem })
      });
      if (res.ok) {
        setNewChecklistItem('');
        fetchChecklist();
        onRefreshBoard();
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleToggleChecklist = async (itemId, currentCompleted) => {
    try {
      const res = await fetch(`${API_BASE}/api/checklist/${itemId}`, {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ is_completed: !currentCompleted })
      });
      if (res.ok) {
        fetchChecklist();
        onRefreshBoard();
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleDeleteChecklist = async (itemId) => {
    try {
      const res = await fetch(`${API_BASE}/api/checklist/${itemId}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        fetchChecklist();
        onRefreshBoard();
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleAddComment = async (e) => {
    e.preventDefault();
    if (!newComment.trim()) return;

    try {
      const res = await fetch(`${API_BASE}/api/tasks/${taskId}/comments`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ content: newComment })
      });
      if (res.ok) {
        setNewComment('');
        fetchComments();
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleToggleAssignee = async (memberId) => {
    const isAssigned = task.assignees.some(a => a.user_id === memberId);
    const method = isAssigned ? 'DELETE' : 'POST';
    const endpoint = isAssigned 
      ? `${API_BASE}/api/tasks/${taskId}/assignees/${memberId}` 
      : `${API_BASE}/api/tasks/${taskId}/assignees`;

    try {
      const res = await fetch(endpoint, {
        method,
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: isAssigned ? undefined : JSON.stringify({ userId: memberId })
      });
      if (res.ok) {
        fetchTaskData();
        onRefreshBoard();
      }
    } catch (err) {
      console.error(err);
    }
  };

  if (loading) return (
    <div className="modal-overlay">
      <div className="modal-content glass-panel" style={{ textAlign: 'center', color: '#9ca3af' }}>
        Loading task details...
      </div>
    </div>
  );

  if (error || !task) return (
    <div className="modal-overlay">
      <div className="modal-content glass-panel" style={{ textAlign: 'center' }}>
        <p style={{ color: '#ef4444', marginBottom: '20px' }}>{error || 'Task not found'}</p>
        <button className="btn btn-secondary btn-sm" onClick={onClose}>Close</button>
      </div>
    </div>
  );

  const completedChecklistItems = checklist.filter(item => item.is_completed).length;
  const progressPercent = checklist.length > 0 
    ? Math.round((completedChecklistItems / checklist.length) * 100) 
    : 0;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content glass-panel task-detail-modal" onClick={(e) => e.stopPropagation()}>
        {/* Modal Header */}
        <div className="task-detail-header">
          <div style={{ flex: 1 }}>
            {isEditing ? (
              <input 
                type="text" 
                className="form-input" 
                value={editTitle} 
                onChange={(e) => setEditTitle(e.target.value)}
                style={{ fontSize: '18px', fontWeight: 700, width: '90%' }}
              />
            ) : (
              <h2 className="modal-title" style={{ fontSize: '20px' }}>{task.title}</h2>
            )}
          </div>
          <button className="icon-btn" onClick={onClose}>✕</button>
        </div>

        {/* Modal Body */}
        <div className="task-detail-body">
          {/* Main Column */}
          <div className="task-detail-main">
            {/* Description */}
            <div>
              <div className="section-title">
                <Clock size={16} /> Description
              </div>
              {isEditing ? (
                <textarea 
                  className="form-input" 
                  value={editDesc} 
                  onChange={(e) => setEditDesc(e.target.value)}
                  style={{ minHeight: '80px', width: '100%', resize: 'vertical' }}
                />
              ) : (
                <p style={{ color: '#9ca3af', fontSize: '14px', whiteSpace: 'pre-wrap', background: 'rgba(255,255,255,0.01)', padding: '12px', borderRadius: '6px' }}>
                  {task.description || 'No description provided.'}
                </p>
              )}
            </div>

            {/* Checklist */}
            <div>
              <div className="section-title">
                <CheckSquare size={16} /> Checklist ({completedChecklistItems}/{checklist.length})
              </div>
              
              {/* Progress Bar */}
              {checklist.length > 0 && (
                <div style={{ background: 'rgba(255,255,255,0.05)', height: '6px', borderRadius: '3px', marginBottom: '16px', overflow: 'hidden', position: 'relative' }}>
                  <div style={{ background: 'var(--accent)', width: `${progressPercent}%`, height: '100%', transition: 'width 0.3s ease' }} />
                </div>
              )}

              <div style={{ marginBottom: '12px' }}>
                {checklist.map(item => (
                  <div key={item.id} className="checklist-item">
                    <label className={`checklist-checkbox-label ${item.is_completed ? 'completed' : ''}`}>
                      <input 
                        type="checkbox" 
                        className="checklist-checkbox" 
                        checked={!!item.is_completed}
                        onChange={() => handleToggleChecklist(item.id, item.is_completed)}
                      />
                      <span>{item.title}</span>
                    </label>
                    <button className="icon-btn" onClick={() => handleDeleteChecklist(item.id)}>
                      <Trash2 size={12} style={{ color: '#ef4444' }} />
                    </button>
                  </div>
                ))}
              </div>

              <form onSubmit={handleAddChecklist} style={{ display: 'flex', gap: '8px' }}>
                <input 
                  type="text" 
                  className="form-input" 
                  placeholder="Add item..." 
                  value={newChecklistItem}
                  onChange={(e) => setNewChecklistItem(e.target.value)}
                  style={{ flex: 1, padding: '8px 12px', fontSize: '13px' }}
                />
                <button type="submit" className="btn btn-secondary btn-sm" style={{ padding: '8px 14px' }}>
                  <Plus size={14} /> Add
                </button>
              </form>
            </div>

            {/* Comments */}
            <div>
              <div className="section-title">
                <MessageSquare size={16} /> Activity & Comments
              </div>

              <div className="comments-list">
                {comments.map(c => (
                  <div key={c.id} className="comment-card">
                    <div 
                      className="user-avatar" 
                      style={{ backgroundColor: c.avatar_color || '#6366f1', width: '28px', height: '28px', fontSize: '11px' }}
                    >
                      {c.username.substring(0,2).toUpperCase()}
                    </div>
                    <div style={{ flex: 1 }}>
                      <div className="comment-header">
                        <span className="comment-author">{c.username}</span>
                        <span className="comment-time">{new Date(c.created_at).toLocaleString()}</span>
                      </div>
                      <p className="comment-content">{c.content}</p>
                    </div>
                  </div>
                ))}
              </div>

              <form onSubmit={handleAddComment} className="comment-input-area">
                <textarea 
                  className="comment-input" 
                  placeholder="Write a comment..." 
                  value={newComment}
                  onChange={(e) => setNewComment(e.target.value)}
                  required
                />
                <button type="submit" className="btn btn-primary btn-sm" style={{ alignSelf: 'flex-end', height: '36px' }}>
                  Send
                </button>
              </form>
            </div>
          </div>

          {/* Sidebar Metadata */}
          <div className="task-detail-sidebar">
            {/* Action buttons */}
            <div>
              <div className="form-label" style={{ marginBottom: '8px' }}>Actions</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {isEditing ? (
                  <button className="btn btn-primary btn-sm" style={{ width: '100%' }} onClick={handleUpdateTask}>
                    Save Changes
                  </button>
                ) : (
                  <button className="btn btn-secondary btn-sm" style={{ width: '100%' }} onClick={() => setIsEditing(true)}>
                    Edit Task Details
                  </button>
                )}

                <button className="btn btn-danger btn-sm" style={{ width: '100%', gap: '8px' }} onClick={handleDeleteTask}>
                  <Trash2 size={14} /> Delete Task
                </button>
              </div>
            </div>

            {/* Priority */}
            <div>
              <div className="section-title" style={{ fontSize: '12px' }}><Tag size={14} /> Priority</div>
              {isEditing ? (
                <select 
                  className="form-input" 
                  value={editPriority} 
                  onChange={(e) => setEditPriority(e.target.value)}
                  style={{ width: '100%', padding: '8px' }}
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </select>
              ) : (
                <div className={`task-priority-badge priority-${task.priority}`} style={{ fontSize: '11px', padding: '4px 10px' }}>
                  {task.priority}
                </div>
              )}
            </div>

            {/* Due Date */}
            <div>
              <div className="section-title" style={{ fontSize: '12px' }}><Calendar size={14} /> Due Date</div>
              {isEditing ? (
                <input 
                  type="date" 
                  className="form-input" 
                  value={editDueDate} 
                  onChange={(e) => setEditDueDate(e.target.value)}
                  style={{ width: '100%', padding: '8px' }}
                />
              ) : (
                <div style={{ fontSize: '14px', color: '#f3f4f6' }}>
                  {task.due_date ? new Date(task.due_date).toLocaleDateString() : 'No due date set'}
                </div>
              )}
            </div>

            {/* Assignees */}
            <div>
              <div className="section-title" style={{ fontSize: '12px' }}><UserPlus size={14} /> Assignees</div>
              
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '12px' }}>
                {task.assignees.map(a => (
                  <div 
                    key={a.user_id} 
                    onClick={() => handleToggleAssignee(a.user_id)}
                    style={{ 
                      display: 'flex', 
                      alignItems: 'center', 
                      gap: '6px', 
                      background: 'rgba(255,255,255,0.04)', 
                      padding: '4px 8px', 
                      borderRadius: '12px',
                      cursor: 'pointer',
                      fontSize: '11px',
                      border: '1px solid rgba(255,255,255,0.06)'
                    }}
                    title="Click to remove assignee"
                  >
                    <div className="user-avatar" style={{ backgroundColor: a.avatar_color || '#6366f1', width: '18px', height: '18px', fontSize: '8px' }}>
                      {a.username.substring(0, 2).toUpperCase()}
                    </div>
                    <span>{a.username}</span>
                  </div>
                ))}
              </div>

              {/* Members dropdown toggle */}
              <div className="form-label" style={{ fontSize: '10px', marginBottom: '6px' }}>Project Members</div>
              <div style={{ maxHeight: '150px', overflowY: 'auto', border: '1px solid var(--glass-border)', borderRadius: '6px', padding: '4px' }}>
                {projectMembers.map(m => {
                  const isAssigned = task.assignees.some(a => a.user_id === m.id);
                  return (
                    <div 
                      key={m.id} 
                      onClick={() => handleToggleAssignee(m.id)}
                      style={{ 
                        display: 'flex', 
                        alignItems: 'center', 
                        justifyContent: 'space-between',
                        padding: '6px 8px', 
                        cursor: 'pointer',
                        borderRadius: '4px',
                        fontSize: '12px',
                        background: isAssigned ? 'rgba(99,102,241,0.08)' : 'transparent',
                        marginBottom: '2px'
                      }}
                      className="assignee-select-item"
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <div className="user-avatar" style={{ backgroundColor: m.avatar_color || '#6366f1', width: '20px', height: '20px', fontSize: '9px' }}>
                          {m.username.substring(0, 2).toUpperCase()}
                        </div>
                        <span>{m.username}</span>
                      </div>
                      <span style={{ fontSize: '10px', color: isAssigned ? 'var(--accent)' : 'var(--text-muted)' }}>
                        {isAssigned ? 'Assigned' : 'Click to assign'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
