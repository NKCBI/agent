// VMS_Project/local-agent/agent.js
require('dotenv').config();
const WebSocket = require('ws');
const axios = require('axios');

const BACKEND_URL = process.env.BACKEND_URL || 'ws://localhost:3001'; // Use wss:// for your Render backend
const AGENT_SECRET = process.env.AGENT_SECRET || 'default-secret-for-testing';
const MEDIAMTX_API_URL = process.env.MEDIAMTX_API_URL || 'http://localhost:9997/v3';

let ws;
let reconnectInterval = 5000; // Reconnect every 5 seconds

function connect() {
    // Append the secret to the connection URL
    const wsUrl = `${BACKEND_URL.replace(/\/$/, '')}/agent-ws?secret=${AGENT_SECRET}`;
    console.log(`[Agent] Attempting to connect to backend at ${wsUrl}`);

    ws = new WebSocket(wsUrl);

    ws.on('open', () => {
        console.log('[Agent] Successfully connected to backend. Listening for commands.');
    });

    ws.on('message', async (message) => {
        try {
            const command = JSON.parse(message);
            console.log('[Agent] Received command from backend:', command.action);

            if (command.action === 'start_stream' && command.data) {
                await handleStartStream(command.data);
            }
        } catch (error) {
            console.error('[Agent] Error processing command:', error.message);
        }
    });

    ws.on('close', () => {
        console.warn(`[Agent] Disconnected from backend. Retrying in ${reconnectInterval / 1000} seconds...`);
        setTimeout(connect, reconnectInterval);
    });

    ws.on('error', (err) => {
        console.error('[Agent] WebSocket error:', err.message);
        // The 'close' event will fire next, triggering the reconnect logic.
    });
}

async function handleStartStream({ pathName, rtspUrl }) {
    console.log(`[Agent] Executing start-stream for path: ${pathName}`);
    try {
        // This is the same logic that was in your backend's /video/start-stream route.
        let pathExists = false;
        try {
            await axios.get(`${MEDIAMTX_API_URL}/config/paths/get/${pathName}`);
            pathExists = true;
        } catch (error) {
            if (error.response && error.response.status !== 404) {
                throw error; // Re-throw if it's not a 'Not Found' error
            }
        }

        if (pathExists) {
            console.log(`[Agent] Path ${pathName} exists. Patching source...`);
            await axios.patch(`${MEDIAMTX_API_URL}/config/paths/patch/${pathName}`, { source: rtspUrl });
            console.log(`[Agent] Successfully patched source for '${pathName}'.`);
        } else {
            console.log(`[Agent] Path ${pathName} does not exist. Creating...`);
            const payload = {
                source: rtspUrl,
                sourceOnDemand: true,
                sourceOnDemandCloseAfter: '60s',
                rtspTransport: 'tcp'
            };
            await axios.post(`${MEDIAMTX_API_URL}/config/paths/add/${pathName}`, payload);
            console.log(`[Agent] Successfully created path '${pathName}'.`);
        }
    } catch (error) {
        const errorMessage = error.response ? JSON.stringify(error.response.data) : error.message;
        console.error(`[Agent] Failed to command MediaMTX for path ${pathName}:`, errorMessage);
    }
}

connect();