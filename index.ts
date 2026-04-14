import { IRacingSDK } from 'irsdk-node';
import { Server } from 'socket.io';
import { io as clientIo } from 'socket.io-client';
import http from 'http';
import readline from 'readline-sync';

import fs from 'fs';
import path from 'path';

const LOCAL_PORT = 3001;
const httpServer = http.createServer();
const localIo = new Server(httpServer, {
  cors: { origin: "*", methods: ["GET", "POST"] }
});

const irsdk = new IRacingSDK();
irsdk.startSDK();

console.log('🚀 iRacing Strategy Bridge Started');

// --- Helper for CLI Args ---
const getArg = (name: string) => {
  const index = process.argv.indexOf(name);
  return index !== -1 ? process.argv[index + 1] : null;
};

// --- Session Setup ---
let mode: number = 1; // Default to Cloud Relay
let relayUrl: string = 'https://iracing-strategy-relay.onrender.com';
let sessionId: string | null = null;
let pin: string = '1234';

// Loader
console.log('📡 Initializing Cloud Relay...');

let remoteSocket: any = null;

const startConnection = (id: string) => {
  sessionId = id;
  console.log(`📡 Connecting to Relay with Team Code: ${sessionId}`);
  remoteSocket = clientIo(relayUrl);
  
  remoteSocket.on('connect', () => {
    console.log('✅ Connected to Team Cloud');
    remoteSocket.emit('host-session', { sessionId, pin });
  });

  remoteSocket.on('session-hosted', (data: any) => {
    console.log(`🚀 MISSION LIVE: ${data.sessionId}`);
    console.log(`🔗 Team Link: https://bespoke-rugelach-1da3a2.netlify.app/?code=${data.sessionId}`);
  });

  remoteSocket.on('error', (err: string) => {
    console.error('❌ Relay Error:', err);
  });
};

// Auto-Detection Loop for Driver Name
let detected = false;
let logCount = 0;
const checkDriver = () => {
    if (detected) return;
    if (irsdk.waitForData(100)) {
        const sessionData: any = irsdk.getSessionData();
        const driverName = sessionData?.DriverInfo?.Drivers?.[sessionData?.DriverInfo?.DriverIdx]?.UserName;
        if (driverName) {
            const cleanName = driverName.replace(/\s+/g, '-').toUpperCase();
            detected = true;
            startConnection(cleanName);
            return;
        }
    }
    
    if (logCount % 10 === 0) {
        console.log('⏳ Waiting for iRacing to start...');
    }
    logCount++;
    
    if (!detected) setTimeout(checkDriver, 2000);
};

checkDriver();

if (mode === 0 || mode === 2) {
  httpServer.listen(LOCAL_PORT);
  console.log(`🏠 Local server listening on port ${LOCAL_PORT}`);
}

// --- Telemetry Loop ---
let lastFuel: number = -1;
let fuelHistory: number[] = [];
let currentLap: number = -1;
let stintStartTime: number = Date.now();

const updateLoop = () => {
  if (irsdk.waitForData(100)) {
    const tele: any = {
      fuelLevel: Number(irsdk.getTelemetryVariable('FuelLevel')?.value || 0),
      fuelPct: Number(irsdk.getTelemetryVariable('FuelLevelPct')?.value || 0),
      lastLapTime: Number(irsdk.getTelemetryVariable('LapLastLapTime')?.value || 0),
      bestLapTime: Number(irsdk.getTelemetryVariable('LapBestLapTime')?.value || 0),
      lap: Number(irsdk.getTelemetryVariable('Lap')?.value || 0),
      sessionTimeRemain: Number(irsdk.getTelemetryVariable('SessionTimeRemain')?.value || 0),
      airTemp: Number(irsdk.getTelemetryVariable('AirTemp')?.value || 0),
      trackTemp: Number(irsdk.getTelemetryVariable('TrackTemp')?.value || 0),
    };

    const sessionData: any = irsdk.getSessionData();
    const trackName: string = sessionData?.WeekendInfo?.TrackDisplayName || 'Unknown';

    if (tele.lap !== currentLap) {
      if (currentLap !== -1 && lastFuel !== -1) {
        const consumed = Number(lastFuel) - Number(tele.fuelLevel);
        if (consumed > 0 && consumed < 20) {
          fuelHistory.push(consumed);
          if (fuelHistory.length > 10) fuelHistory.shift();
        }
      }
      currentLap = Number(tele.lap);
      lastFuel = Number(tele.fuelLevel);
    }

    const avgFuel = fuelHistory.length > 0 
      ? fuelHistory.reduce((a: number, b: number) => a + b, 0) / fuelHistory.length 
      : 0;

    const data = {
      ...tele,
      trackName,
      avgFuelPerLap: avgFuel,
      lapsOnTank: avgFuel > 0 ? (tele.fuelLevel / avgFuel) : 0,
       stintStartTime: stintStartTime
    };

    if (mode === 0 || mode === 2) localIo.emit('telemetry', data);
    if ((mode === 1 || mode === 2) && remoteSocket?.connected) {
      remoteSocket.emit('relay-telemetry', { sessionId, data });
    }
  }
  setTimeout(updateLoop, 500);
};

updateLoop();

process.on('SIGINT', () => {
  irsdk.stopSDK();
  process.exit();
});
