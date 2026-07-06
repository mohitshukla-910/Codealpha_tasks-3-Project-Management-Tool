const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { getDb } = require('./db');

const JWT_SECRET = process.env.JWT_SECRET || 'collab-task-manager-secret-key-12345';

// Helper function to broadcast WS events to a project group
let broadcastToProject = () => {};
// Helper function to send private notification to a specific user
let sendPrivateNotification = () => {};

function setBroadcastHandlers(projectBroadcast, privateNotify) {
  broadcastToProject = projectBroadcast;
  sendPrivateNotification = privateNotify;
}

// Authentication Middleware
async function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) return res.status(401).json({ error: 'Access token required' });

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) return res.status(403).json({ error: 'Invalid or expired token' });
    req.user = user;
    next();
  });
}

// Helper to push notification to database and send it live if user is connected
async function createNotification(db, userId, senderId, projectId, taskId, message) {
  if (userId === senderId) return; // Don't notify oneself
  
  const result = await db.run(
    `INSERT INTO notifications (user_id, sender_id, project_id, task_id, message) 
     VALUES (?, ?, ?, ?, ?)`,
    [userId, senderId, projectId, taskId, message]
  );
  
  const notificationId = result.lastID;
  const notification = await db.get(
    `SELECT n.*, u.username as sender_name, u.avatar_color as sender_color 
     FROM notifications n 
     JOIN users u ON n.sender_id = u.id 
     WHERE n.id = ?`,
    [notificationId]
  );

  if (notification) {
    sendPrivateNotification(userId, {
      type: 'notification',
      data: notification
    });
  }
}

// ==========================================
// AUTHENTICATION
// ==========================================

router.post('/auth/register', async (req, res) => {
  try {
    const { username, email, password } = req.body;
    if (!username || !email || !password) {
      return res.status(400).json({ error: 'All fields are required' });
    }

    const db = getDb();
    
    // Hash password
    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(password, salt);

    // Random avatar color in HSL
    const randomHue = Math.floor(Math.random() * 360);
    const avatarColor = `hsl(${randomHue}, 70%, 45%)`;

    const result = await db.run(
      'INSERT INTO users (username, email, password_hash, avatar_color) VALUES (?, ?, ?, ?)',
      [username, email, passwordHash, avatarColor]
    );

    const token = jwt.sign({ id: result.lastID, username, email }, JWT_SECRET, { expiresIn: '7d' });
    res.status(201).json({ token, user: { id: result.lastID, username, email, avatar_color: avatarColor } });
  } catch (error) {
    if (error.message.includes('UNIQUE constraint failed: users.username')) {
      return res.status(400).json({ error: 'Username is already taken' });
    }
    if (error.message.includes('UNIQUE constraint failed: users.email')) {
      return res.status(400).json({ error: 'Email is already registered' });
    }
    res.status(500).json({ error: error.message });
  }
});

router.post('/auth/login', async (req, res) => {
  try {
    const { emailOrUsername, password } = req.body;
    if (!emailOrUsername || !password) {
      return res.status(400).json({ error: 'All fields are required' });
    }

    const db = getDb();
    const user = await db.get(
      'SELECT * FROM users WHERE email = ? OR username = ?',
      [emailOrUsername, emailOrUsername]
    );

    if (!user) {
      return res.status(400).json({ error: 'Invalid username/email or password' });
    }

    const validPassword = await bcrypt.compare(password, user.password_hash);
    if (!validPassword) {
      return res.status(400).json({ error: 'Invalid username/email or password' });
    }

    const token = jwt.sign({ id: user.id, username: user.username, email: user.email }, JWT_SECRET, { expiresIn: '7d' });
    res.json({ token, user: { id: user.id, username: user.username, email: user.email, avatar_color: user.avatar_color } });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/auth/me', authenticateToken, async (req, res) => {
  try {
    const db = getDb();
    const user = await db.get('SELECT id, username, email, avatar_color FROM users WHERE id = ?', [req.user.id]);
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json(user);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Search users for project invite
router.get('/users/search', authenticateToken, async (req, res) => {
  try {
    const { query } = req.query;
    if (!query) return res.json([]);
    
    const db = getDb();
    const users = await db.all(
      'SELECT id, username, email, avatar_color FROM users WHERE (username LIKE ? OR email LIKE ?) AND id != ? LIMIT 10',
      [`%${query}%`, `%${query}%`, req.user.id]
    );
    res.json(users);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ==========================================
// PROJECTS & MEMBERS
// ==========================================

router.get('/projects', authenticateToken, async (req, res) => {
  try {
    const db = getDb();
    const projects = await db.all(
      `SELECT p.*, u.username as owner_name, u.avatar_color as owner_color,
       (SELECT COUNT(*) FROM project_members WHERE project_id = p.id) as member_count
       FROM projects p
       JOIN project_members pm ON p.id = pm.project_id
       JOIN users u ON p.owner_id = u.id
       WHERE pm.user_id = ?`,
      [req.user.id]
    );
    res.json(projects);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/projects', authenticateToken, async (req, res) => {
  try {
    const { name, description, bg_color } = req.body;
    if (!name) return res.status(400).json({ error: 'Project name is required' });

    const db = getDb();
    
    // Begin transaction
    await db.run('BEGIN TRANSACTION');

    const result = await db.run(
      'INSERT INTO projects (name, description, bg_color, owner_id) VALUES (?, ?, ?, ?)',
      [name, description, bg_color || '#6366f1', req.user.id]
    );
    const projectId = result.lastID;

    // Add owner to members
    await db.run(
      'INSERT INTO project_members (project_id, user_id, role) VALUES (?, ?, ?)',
      [projectId, req.user.id, 'owner']
    );

    // Create default columns
    const defaultColumns = ['To Do', 'In Progress', 'Done'];
    for (let i = 0; i < defaultColumns.length; i++) {
      await db.run(
        'INSERT INTO columns (project_id, name, position) VALUES (?, ?, ?)',
        [projectId, defaultColumns[i], i]
      );
    }

    await db.run('COMMIT');

    const project = await db.get('SELECT * FROM projects WHERE id = ?', [projectId]);
    res.status(201).json(project);
  } catch (error) {
    await db.run('ROLLBACK');
    res.status(500).json({ error: error.message });
  }
});

router.get('/projects/:id', authenticateToken, async (req, res) => {
  try {
    const db = getDb();
    const projectId = req.params.id;

    // Check membership
    const membership = await db.get(
      'SELECT role FROM project_members WHERE project_id = ? AND user_id = ?',
      [projectId, req.user.id]
    );
    if (!membership) return res.status(403).json({ error: 'Access denied' });

    // Fetch Project Details
    const project = await db.get(
      `SELECT p.*, u.username as owner_name, u.avatar_color as owner_color 
       FROM projects p 
       JOIN users u ON p.owner_id = u.id 
       WHERE p.id = ?`,
      [projectId]
    );

    // Fetch Project Members
    const members = await db.all(
      `SELECT u.id, u.username, u.email, u.avatar_color, pm.role 
       FROM users u 
       JOIN project_members pm ON u.id = pm.user_id 
       WHERE pm.project_id = ?`,
      [projectId]
    );

    // Fetch Columns
    const columns = await db.all(
      'SELECT id, name, position FROM columns WHERE project_id = ? ORDER BY position ASC',
      [projectId]
    );

    // Fetch Tasks
    const tasks = await db.all(
      'SELECT id, column_id, title, description, priority, due_date, position FROM tasks WHERE project_id = ? ORDER BY position ASC',
      [projectId]
    );

    // Fetch Task Assignees for all tasks
    const taskIds = tasks.map(t => t.id);
    let assignees = [];
    if (taskIds.length > 0) {
      assignees = await db.all(
        `SELECT ta.task_id, u.id as user_id, u.username, u.avatar_color 
         FROM task_assignees ta 
         JOIN users u ON ta.user_id = u.id 
         WHERE ta.task_id IN (${taskIds.join(',')})`
      );
    }

    // Attach assignees to tasks
    const tasksWithAssignees = tasks.map(t => ({
      ...t,
      assignees: assignees.filter(a => a.task_id === t.id)
    }));

    res.json({
      project,
      members,
      columns,
      tasks: tasksWithAssignees
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.delete('/projects/:id', authenticateToken, async (req, res) => {
  try {
    const db = getDb();
    const projectId = req.params.id;

    // Must be project owner
    const project = await db.get('SELECT owner_id FROM projects WHERE id = ?', [projectId]);
    if (!project) return res.status(404).json({ error: 'Project not found' });
    if (project.owner_id !== req.user.id) return res.status(403).json({ error: 'Only owners can delete projects' });

    await db.run('DELETE FROM projects WHERE id = ?', [projectId]);
    res.json({ success: true, message: 'Project deleted successfully' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Add member to project
router.post('/projects/:id/members', authenticateToken, async (req, res) => {
  try {
    const { userIdOrEmail } = req.body;
    const projectId = req.params.id;
    const db = getDb();

    // Check if current user is owner/member
    const membership = await db.get(
      'SELECT role FROM project_members WHERE project_id = ? AND user_id = ?',
      [projectId, req.user.id]
    );
    if (!membership) return res.status(403).json({ error: 'Access denied' });

    // Find the invitee user
    const invitee = await db.get(
      'SELECT id, username, email, avatar_color FROM users WHERE id = ? OR email = ? OR username = ?',
      [userIdOrEmail, userIdOrEmail, userIdOrEmail]
    );
    if (!invitee) return res.status(404).json({ error: 'User not found' });

    // Check if already member
    const existingMember = await db.get(
      'SELECT 1 FROM project_members WHERE project_id = ? AND user_id = ?',
      [projectId, invitee.id]
    );
    if (existingMember) return res.status(400).json({ error: 'User is already a member' });

    await db.run(
      'INSERT INTO project_members (project_id, user_id, role) VALUES (?, ?, ?)',
      [projectId, invitee.id, 'member']
    );

    // Notify user
    const project = await db.get('SELECT name FROM projects WHERE id = ?', [projectId]);
    await createNotification(
      db, 
      invitee.id, 
      req.user.id, 
      projectId, 
      null, 
      `added you to the project "${project.name}"`
    );

    // Broadcast project refresh event
    broadcastToProject(projectId, { type: 'project_refresh', projectId });

    res.json({ success: true, member: invitee });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ==========================================
// COLUMNS
// ==========================================

router.post('/projects/:id/columns', authenticateToken, async (req, res) => {
  try {
    const { name } = req.body;
    const projectId = req.params.id;
    if (!name) return res.status(400).json({ error: 'Column name is required' });

    const db = getDb();
    
    // Get current max position
    const maxPos = await db.get('SELECT MAX(position) as max FROM columns WHERE project_id = ?', [projectId]);
    const nextPos = (maxPos && maxPos.max !== null) ? maxPos.max + 1 : 0;

    const result = await db.run(
      'INSERT INTO columns (project_id, name, position) VALUES (?, ?, ?)',
      [projectId, name, nextPos]
    );

    const newColumn = { id: result.lastID, name, position: nextPos, project_id: projectId };
    
    // Broadcast creation
    broadcastToProject(projectId, { type: 'project_refresh', projectId });

    res.status(201).json(newColumn);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.put('/columns/:id', authenticateToken, async (req, res) => {
  try {
    const { name } = req.body;
    const columnId = req.params.id;
    const db = getDb();

    const column = await db.get('SELECT project_id FROM columns WHERE id = ?', [columnId]);
    if (!column) return res.status(404).json({ error: 'Column not found' });

    await db.run('UPDATE columns SET name = ? WHERE id = ?', [name, columnId]);

    broadcastToProject(column.project_id, { type: 'project_refresh', projectId: column.project_id });

    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.delete('/columns/:id', authenticateToken, async (req, res) => {
  try {
    const columnId = req.params.id;
    const db = getDb();

    const column = await db.get('SELECT project_id FROM columns WHERE id = ?', [columnId]);
    if (!column) return res.status(404).json({ error: 'Column not found' });

    await db.run('DELETE FROM columns WHERE id = ?', [columnId]);

    broadcastToProject(column.project_id, { type: 'project_refresh', projectId: column.project_id });

    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ==========================================
// TASKS
// ==========================================

router.post('/projects/:id/tasks', authenticateToken, async (req, res) => {
  try {
    const { columnId, title, description, priority, due_date } = req.body;
    const projectId = req.params.id;
    if (!title || !columnId) return res.status(400).json({ error: 'Title and Column are required' });

    const db = getDb();

    // Get max position in column
    const maxPos = await db.get('SELECT MAX(position) as max FROM tasks WHERE column_id = ?', [columnId]);
    const nextPos = (maxPos && maxPos.max !== null) ? maxPos.max + 1 : 0;

    const result = await db.run(
      `INSERT INTO tasks (column_id, project_id, title, description, priority, due_date, position) 
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [columnId, projectId, title, description || '', priority || 'medium', due_date || '', nextPos]
    );

    const newTask = {
      id: result.lastID,
      column_id: Number(columnId),
      project_id: Number(projectId),
      title,
      description: description || '',
      priority: priority || 'medium',
      due_date: due_date || '',
      position: nextPos,
      assignees: []
    };

    broadcastToProject(projectId, { type: 'project_refresh', projectId });

    res.status(201).json(newTask);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/tasks/:id', authenticateToken, async (req, res) => {
  try {
    const taskId = req.params.id;
    const db = getDb();

    const task = await db.get(
      `SELECT t.*, c.name as column_name 
       FROM tasks t
       JOIN columns c ON t.column_id = c.id
       WHERE t.id = ?`,
      [taskId]
    );

    if (!task) return res.status(404).json({ error: 'Task not found' });

    // Fetch assignees
    const assignees = await db.all(
      `SELECT ta.user_id, u.username, u.avatar_color 
       FROM task_assignees ta
       JOIN users u ON ta.user_id = u.id
       WHERE ta.task_id = ?`,
      [taskId]
    );

    task.assignees = assignees;
    res.json(task);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.put('/tasks/:id', authenticateToken, async (req, res) => {
  try {
    const { title, description, priority, due_date } = req.body;
    const taskId = req.params.id;
    const db = getDb();

    const task = await db.get('SELECT project_id FROM tasks WHERE id = ?', [taskId]);
    if (!task) return res.status(404).json({ error: 'Task not found' });

    await db.run(
      `UPDATE tasks 
       SET title = ?, description = ?, priority = ?, due_date = ? 
       WHERE id = ?`,
      [title, description, priority, due_date, taskId]
    );

    broadcastToProject(task.project_id, { type: 'project_refresh', projectId: task.project_id });

    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.delete('/tasks/:id', authenticateToken, async (req, res) => {
  try {
    const taskId = req.params.id;
    const db = getDb();

    const task = await db.get('SELECT project_id FROM tasks WHERE id = ?', [taskId]);
    if (!task) return res.status(404).json({ error: 'Task not found' });

    await db.run('DELETE FROM tasks WHERE id = ?', [taskId]);

    broadcastToProject(task.project_id, { type: 'project_refresh', projectId: task.project_id });

    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Move task (reorder or shift column)
router.put('/tasks/:id/move', authenticateToken, async (req, res) => {
  try {
    const { targetColumnId, newPosition } = req.body;
    const taskId = req.params.id;
    const db = getDb();

    const task = await db.get('SELECT * FROM tasks WHERE id = ?', [taskId]);
    if (!task) return res.status(404).json({ error: 'Task not found' });

    const sourceColumnId = task.column_id;
    const sourcePosition = task.position;

    await db.run('BEGIN TRANSACTION');

    if (sourceColumnId === targetColumnId) {
      // Reordering in the same column
      if (sourcePosition < newPosition) {
        await db.run(
          'UPDATE tasks SET position = position - 1 WHERE column_id = ? AND position > ? AND position <= ?',
          [sourceColumnId, sourcePosition, newPosition]
        );
      } else if (sourcePosition > newPosition) {
        await db.run(
          'UPDATE tasks SET position = position + 1 WHERE column_id = ? AND position >= ? AND position < ?',
          [sourceColumnId, newPosition, sourcePosition]
        );
      }
    } else {
      // Moving to a different column
      // Shift down positions in target column
      await db.run(
        'UPDATE tasks SET position = position + 1 WHERE column_id = ? AND position >= ?',
        [targetColumnId, newPosition]
      );
      // Shift up positions in source column
      await db.run(
        'UPDATE tasks SET position = position - 1 WHERE column_id = ? AND position > ?',
        [sourceColumnId, sourcePosition]
      );
    }

    await db.run(
      'UPDATE tasks SET column_id = ?, position = ? WHERE id = ?',
      [targetColumnId, newPosition, taskId]
    );

    await db.run('COMMIT');

    broadcastToProject(task.project_id, { type: 'project_refresh', projectId: task.project_id });

    res.json({ success: true });
  } catch (error) {
    await db.run('ROLLBACK');
    res.status(500).json({ error: error.message });
  }
});

// Assign member to task
router.post('/tasks/:id/assignees', authenticateToken, async (req, res) => {
  try {
    const { userId } = req.body;
    const taskId = req.params.id;
    const db = getDb();

    const task = await db.get('SELECT project_id, title FROM tasks WHERE id = ?', [taskId]);
    if (!task) return res.status(404).json({ error: 'Task not found' });

    // Check if assignee is member of project
    const isMember = await db.get(
      'SELECT 1 FROM project_members WHERE project_id = ? AND user_id = ?',
      [task.project_id, userId]
    );
    if (!isMember) return res.status(400).json({ error: 'User is not a member of this project' });

    await db.run(
      'INSERT OR IGNORE INTO task_assignees (task_id, user_id) VALUES (?, ?)',
      [taskId, userId]
    );

    // Notify user
    await createNotification(
      db, 
      userId, 
      req.user.id, 
      task.project_id, 
      taskId, 
      `assigned you to the task "${task.title}"`
    );

    broadcastToProject(task.project_id, { type: 'project_refresh', projectId: task.project_id });

    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Remove assignee from task
router.delete('/tasks/:id/assignees/:userId', authenticateToken, async (req, res) => {
  try {
    const taskId = req.params.id;
    const userId = req.params.userId;
    const db = getDb();

    const task = await db.get('SELECT project_id, title FROM tasks WHERE id = ?', [taskId]);
    if (!task) return res.status(404).json({ error: 'Task not found' });

    await db.run(
      'DELETE FROM task_assignees WHERE task_id = ? AND user_id = ?',
      [taskId, userId]
    );

    // Notify user of removal (optional, let's notify they were unassigned)
    await createNotification(
      db, 
      userId, 
      req.user.id, 
      task.project_id, 
      taskId, 
      `removed you from the task "${task.title}"`
    );

    broadcastToProject(task.project_id, { type: 'project_refresh', projectId: task.project_id });

    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ==========================================
// COMMENTS
// ==========================================

router.get('/tasks/:id/comments', authenticateToken, async (req, res) => {
  try {
    const taskId = req.params.id;
    const db = getDb();

    const comments = await db.all(
      `SELECT c.*, u.username, u.avatar_color 
       FROM comments c 
       JOIN users u ON c.user_id = u.id 
       WHERE c.task_id = ? 
       ORDER BY c.created_at ASC`,
      [taskId]
    );
    res.json(comments);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/tasks/:id/comments', authenticateToken, async (req, res) => {
  try {
    const { content } = req.body;
    const taskId = req.params.id;
    if (!content) return res.status(400).json({ error: 'Comment content cannot be empty' });

    const db = getDb();
    const task = await db.get('SELECT project_id, title FROM tasks WHERE id = ?', [taskId]);
    if (!task) return res.status(404).json({ error: 'Task not found' });

    const result = await db.run(
      'INSERT INTO comments (task_id, user_id, content) VALUES (?, ?, ?)',
      [taskId, req.user.id, content]
    );

    const comment = await db.get(
      `SELECT c.*, u.username, u.avatar_color 
       FROM comments c 
       JOIN users u ON c.user_id = u.id 
       WHERE c.id = ?`,
      [result.lastID]
    );

    // Notify other assignees on this task
    const assignees = await db.all('SELECT user_id FROM task_assignees WHERE task_id = ?', [taskId]);
    for (const assignee of assignees) {
      if (assignee.user_id !== req.user.id) {
        await createNotification(
          db,
          assignee.user_id,
          req.user.id,
          task.project_id,
          taskId,
          `commented on "${task.title}": "${content.substring(0, 30)}${content.length > 30 ? '...' : ''}"`
        );
      }
    }

    // Broadcast new comment to the project room (so detail modals sync instantly)
    broadcastToProject(task.project_id, { 
      type: 'comment_added', 
      projectId: task.project_id,
      data: comment 
    });

    res.status(201).json(comment);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ==========================================
// CHECKLISTS
// ==========================================

router.get('/tasks/:id/checklist', authenticateToken, async (req, res) => {
  try {
    const taskId = req.params.id;
    const db = getDb();
    const items = await db.all('SELECT * FROM checklists WHERE task_id = ? ORDER BY position ASC', [taskId]);
    res.json(items);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.post('/tasks/:id/checklist', authenticateToken, async (req, res) => {
  try {
    const { title } = req.body;
    const taskId = req.params.id;
    if (!title) return res.status(400).json({ error: 'Title is required' });

    const db = getDb();
    const task = await db.get('SELECT project_id FROM tasks WHERE id = ?', [taskId]);
    if (!task) return res.status(404).json({ error: 'Task not found' });

    const maxPos = await db.get('SELECT MAX(position) as max FROM checklists WHERE task_id = ?', [taskId]);
    const nextPos = (maxPos && maxPos.max !== null) ? maxPos.max + 1 : 0;

    const result = await db.run(
      'INSERT INTO checklists (task_id, title, is_completed, position) VALUES (?, ?, 0, ?)',
      [taskId, title, nextPos]
    );

    const newItem = { id: result.lastID, task_id: Number(taskId), title, is_completed: 0, position: nextPos };
    
    broadcastToProject(task.project_id, { type: 'project_refresh', projectId: task.project_id });

    res.status(201).json(newItem);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.put('/checklist/:id', authenticateToken, async (req, res) => {
  try {
    const { is_completed, title } = req.body;
    const checklistId = req.params.id;
    const db = getDb();

    const item = await db.get(
      'SELECT c.task_id, t.project_id FROM checklists c JOIN tasks t ON c.task_id = t.id WHERE c.id = ?',
      [checklistId]
    );
    if (!item) return res.status(404).json({ error: 'Checklist item not found' });

    if (title !== undefined && is_completed !== undefined) {
      await db.run('UPDATE checklists SET title = ?, is_completed = ? WHERE id = ?', [title, is_completed ? 1 : 0, checklistId]);
    } else if (title !== undefined) {
      await db.run('UPDATE checklists SET title = ? WHERE id = ?', [title, checklistId]);
    } else if (is_completed !== undefined) {
      await db.run('UPDATE checklists SET is_completed = ? WHERE id = ?', [is_completed ? 1 : 0, checklistId]);
    }

    broadcastToProject(item.project_id, { type: 'project_refresh', projectId: item.project_id });

    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.delete('/checklist/:id', authenticateToken, async (req, res) => {
  try {
    const checklistId = req.params.id;
    const db = getDb();

    const item = await db.get(
      'SELECT c.task_id, t.project_id FROM checklists c JOIN tasks t ON c.task_id = t.id WHERE c.id = ?',
      [checklistId]
    );
    if (!item) return res.status(404).json({ error: 'Checklist item not found' });

    await db.run('DELETE FROM checklists WHERE id = ?', [checklistId]);

    broadcastToProject(item.project_id, { type: 'project_refresh', projectId: item.project_id });

    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ==========================================
// NOTIFICATIONS
// ==========================================

router.get('/notifications', authenticateToken, async (req, res) => {
  try {
    const db = getDb();
    const notifications = await db.all(
      `SELECT n.*, u.username as sender_name, u.avatar_color as sender_color 
       FROM notifications n
       JOIN users u ON n.sender_id = u.id
       WHERE n.user_id = ?
       ORDER BY n.created_at DESC LIMIT 50`,
      [req.user.id]
    );
    res.json(notifications);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.put('/notifications/read', authenticateToken, async (req, res) => {
  try {
    const { ids } = req.body; // Array of ids or 'all'
    const db = getDb();

    if (ids === 'all') {
      await db.run('UPDATE notifications SET is_read = 1 WHERE user_id = ?', [req.user.id]);
    } else if (Array.isArray(ids)) {
      if (ids.length > 0) {
        const placeholders = ids.map(() => '?').join(',');
        await db.run(
          `UPDATE notifications SET is_read = 1 WHERE user_id = ? AND id IN (${placeholders})`,
          [req.user.id, ...ids]
        );
      }
    } else {
      return res.status(400).json({ error: 'Invalid parameters' });
    }

    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = {
  router,
  setBroadcastHandlers,
  authenticateToken
};
