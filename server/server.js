const express = require('express');
const cors = require('cors');
const http = require('http');
const WebSocket = require('ws');
const jwt = require('jsonwebtoken');
const path = require('path');
const { initDb } = require('./db');
const { router: apiRouter, setBroadcastHandlers } = require('./routes');

const JWT_SECRET = process.env.JWT_SECRET || 'collab-task-manager-secret-key-12345';
const PORT = process.env.PORT || 5000;

const app = express();
app.use(cors());
app.use(express.json());

// API routes
app.use('/api', apiRouter);

// Serve static assets in production
const clientDistPath = path.join(__dirname, '../client/dist');
app.use(express.static(clientDistPath));

app.get('*', (req, res, next) => {
  // If it's an API route, pass through
  if (req.path.startsWith('/api')) return next();
  res.sendFile(path.join(clientDistPath, 'index.html'));
});

const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

// Subscription maps
const projectRooms = new Map(); // projectId -> Set of WS connections
const userConnections = new Map(); // userId -> Set of WS connections

// Broadcast a message to all users subscribed to a specific project
function broadcastToProject(projectId, payload) {
  const pId = String(projectId);
  const clients = projectRooms.get(pId);
  if (clients) {
    const data = JSON.stringify(payload);
    clients.forEach(client => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(data);
      }
    });
  }
}

// Send a message directly to a specific user
function sendPrivateNotification(userId, payload) {
  const uId = String(userId);
  const clients = userConnections.get(uId);
  if (clients) {
    const data = JSON.stringify(payload);
    clients.forEach(client => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(data);
      }
    });
  }
}

// Connect routes broadcast handlers
setBroadcastHandlers(broadcastToProject, sendPrivateNotification);

wss.on('connection', (ws, req) => {
  let authenticatedUser = null;
  let subscribedProjects = new Set();

  // Try to authenticate using query token
  const urlParts = req.url.split('?');
  const queryParams = new URLSearchParams(urlParts[1] || '');
  const token = queryParams.get('token');

  if (token) {
    try {
      const decoded = jwt.verify(token, JWT_SECRET);
      authenticatedUser = decoded;
      
      const userIdStr = String(authenticatedUser.id);
      if (!userConnections.has(userIdStr)) {
        userConnections.set(userIdStr, new Set());
      }
      userConnections.get(userIdStr).add(ws);
      console.log(`User connected via WS: ${authenticatedUser.username} (ID: ${authenticatedUser.id})`);
    } catch (err) {
      console.log('WS authentication failed:', err.message);
      ws.close(4001, 'Unauthorized');
      return;
    }
  } else {
    // Require auth to connect
    ws.close(4001, 'Unauthorized');
    return;
  }

  ws.on('message', (message) => {
    try {
      const payload = JSON.parse(message);
      console.log('WS received:', payload);

      switch (payload.type) {
        case 'subscribe':
          if (payload.projectId) {
            const pId = String(payload.projectId);
            if (!projectRooms.has(pId)) {
              projectRooms.set(pId, new Set());
            }
            projectRooms.get(pId).add(ws);
            subscribedProjects.add(pId);
            console.log(`User ${authenticatedUser.username} subscribed to project ${pId}`);
          }
          break;

        case 'unsubscribe':
          if (payload.projectId) {
            const pId = String(payload.projectId);
            if (projectRooms.has(pId)) {
              projectRooms.get(pId).delete(ws);
              if (projectRooms.get(pId).size === 0) {
                projectRooms.delete(pId);
              }
            }
            subscribedProjects.delete(pId);
            console.log(`User ${authenticatedUser.username} unsubscribed from project ${pId}`);
          }
          break;

        case 'ping':
          ws.send(JSON.stringify({ type: 'pong' }));
          break;

        default:
          console.log('Unknown message type:', payload.type);
      }
    } catch (error) {
      console.error('Error handling WS message:', error.message);
    }
  });

  ws.on('close', () => {
    if (authenticatedUser) {
      const userIdStr = String(authenticatedUser.id);
      if (userConnections.has(userIdStr)) {
        userConnections.get(userIdStr).delete(ws);
        if (userConnections.get(userIdStr).size === 0) {
          userConnections.delete(userIdStr);
        }
      }
      console.log(`User disconnected WS: ${authenticatedUser.username}`);
    }

    // Clean up project room subscriptions
    subscribedProjects.forEach(pId => {
      if (projectRooms.has(pId)) {
        projectRooms.get(pId).delete(ws);
        if (projectRooms.get(pId).size === 0) {
          projectRooms.delete(pId);
        }
      }
    });
  });
});

// Run server after DB initialization
initDb().then(() => {
  server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
}).catch(err => {
  console.error('Failed to start server:', err);
});
