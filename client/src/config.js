const isDev = window.location.port === '5173' || window.location.port === '3000';

export const API_BASE = isDev ? 'http://localhost:5000' : window.location.origin;

export const WS_BASE = isDev 
  ? 'ws://localhost:5000' 
  : (window.location.protocol === 'https:' ? 'wss:' : 'ws:') + '//' + window.location.host;
