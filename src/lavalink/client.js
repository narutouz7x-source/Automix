const { LavalinkManager } = require("lavalink-client");

function createLavalinkManager(discordClient, config) {
  const manager = new LavalinkManager({
    nodes: [{
      id: "primary",
      host: config.lavalinkHost,
      port: config.lavalinkPort,
      authorization: config.lavalinkPassword,
      secure: config.lavalinkSecure,
      retryAmount: 10,
      retryDelay: 5_000
    }],
    sendToShard: (guildId, payload) => {
      const guild = discordClient.guilds.cache.get(guildId);
      guild?.shard?.send(payload);
    },
    autoSkip: false,
    client: {
      id: config.clientId,
      username: "Automix"
    },
    playerOptions: {
      defaultSearchPlatform: config.lavalinkSearchPrefix.replace(/:$/, ""),
      allowCustomSources: true
    }
  });

  discordClient.on("raw", packet => {
    void manager.sendRawData(packet).catch(error => {
      console.error("Lavalink voice-state forwarding error:", error.message);
    });
  });
  manager.nodeManager.on("connect", node => {
    console.log(`Lavalink node connected: ${node.id}`);
  });
  manager.nodeManager.on("error", (node, error) => {
    console.error(`Lavalink node error (${node.id}):`, error.message);
  });
  manager.nodeManager.on("disconnect", (node, reason) => {
    console.warn(`Lavalink node disconnected (${node.id}):`, reason || "unknown reason");
  });

  return manager;
}

module.exports = { createLavalinkManager };
