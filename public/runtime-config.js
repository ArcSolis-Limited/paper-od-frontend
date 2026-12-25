// Runtime configuration for Overnight Desk frontend
// This file is replaced by deployment scripts with environment-specific values

(function() {
  window.overnightDeskConfig = window.overnightDeskConfig || {};
  
  // API origin for backend requests
  // Set by deployment: window.overnightDeskConfig.apiOrigin = "https://api-paper-overnight-desk.arc-solis.com";
  
  // Trade stream WebSocket URLs
  // For production paper desk:
  // window.overnightDeskConfig.evmTradeStreamUrl = "wss://api-paper-overnight-desk.arc-solis.com/trades/evm";
  // window.overnightDeskConfig.solanaTradeStreamUrl = "wss://api-paper-overnight-desk.arc-solis.com/trades";
  // For local development:
  // window.overnightDeskConfig.evmTradeStreamUrl = "ws://localhost:18770";
  // window.overnightDeskConfig.solanaTradeStreamUrl = "ws://localhost:18766";
})();
