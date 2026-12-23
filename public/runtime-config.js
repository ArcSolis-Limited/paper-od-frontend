// Runtime configuration for Overnight Desk frontend
// This file is replaced by deployment scripts with environment-specific values

(function() {
  window.overnightDeskConfig = window.overnightDeskConfig || {};
  
  // API origin for backend requests
  // Set by deployment: window.overnightDeskConfig.apiOrigin = "https://api-paper-overnight-desk.arc-solis.com";
  
  // Trade stream WebSocket URL (optional, defaults in dashboard.js)
  // For Solana: window.overnightDeskConfig.tradeStreamUrl = "wss://api-paper-overnight-desk.arc-solis.com:18766/trades";
  
  // Example development override:
  // window.overnightDeskConfig = {
  //   apiOrigin: "http://localhost:8765",
  //   tradeStreamUrl: "ws://localhost:18766"
  // };
})();
