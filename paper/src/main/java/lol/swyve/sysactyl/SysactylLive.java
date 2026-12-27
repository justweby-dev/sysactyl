package lol.swyve.sysactyl;

import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.Locale;
import java.util.Properties;
import java.util.StringJoiner;
import java.util.concurrent.atomic.AtomicBoolean;
import org.bukkit.entity.Player;
import org.bukkit.plugin.java.JavaPlugin;

/** Snapshot Bukkit state on the game thread. Only HTTP runs asynchronously. */
public final class SysactylLive extends JavaPlugin {
    private final AtomicBoolean pending = new AtomicBoolean();
    private volatile long nextWarning;
    private URI url;
    private String token;
    private HttpClient http;

    @Override public void onEnable() {
        Path config = getDataFolder().toPath().resolve("settings.properties");
        Properties values = new Properties();
        try {
            Files.createDirectories(config.getParent());
            try (InputStream input = Files.newInputStream(config)) {
                values.load(input);
            }
            url = URI.create(values.getProperty("url", ""));
            token = values.getProperty("token", "");
            if (!"https".equals(url.getScheme()) || url.getHost() == null || url.getUserInfo() != null
                    || url.getRawQuery() != null || url.getFragment() != null || !url.getPath().matches("/live/[0-9]+")
                    || !token.matches("[0-9a-f]{64}")) throw new IllegalArgumentException();
        } catch (Exception badConfig) {
            getLogger().warning("Download settings.properties from Servers > Players, put it in plugins/SysactylLive and restart.");
            return;
        }
        http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(4)).followRedirects(HttpClient.Redirect.NEVER).build();
        getServer().getScheduler().runTaskTimer(this, (Runnable) this::snapshot, 40L, 100L);
        getLogger().info("Player feed scheduled every 100 ticks.");
    }

    private static String escape(String s) {
        return s.replaceAll("[\\p{Cntrl}]", "_").replace("\\","\\\\").replace("\"","\\\"");
    }
    private void snapshot() {
        if (pending.get()) return;
        long now = System.currentTimeMillis();
        StringJoiner players = new StringJoiner(",", "[", "]");
        for (Player p : getServer().getOnlinePlayers()) {
            String name = p.getName();
            if (!name.matches("[a-zA-Z0-9_]{1,16}")) continue;
            long login = p.getLastLogin();
            long minutes = login <= 0 ? 0 : Math.max(0,(now-login)/60000);
            String world = p.getWorld().getName();
            if (world.length() > 80) world = world.substring(0,80);
            players.add("{\"name\":\"" + name + "\",\"world\":\"" + escape(world) + "\",\"ms\":" + Math.max(0,p.getPing())
                + ",\"minutes\":" + minutes + ",\"mode\":\"" + p.getGameMode().name().toLowerCase(Locale.ROOT) + "\"}");
        }
        double tps = Math.min(20, Math.round(getServer().getTPS()[0]*10)/10.0);
        String body = "{\"time\":" + now + ",\"max\":" + getServer().getMaxPlayers() + ",\"tps\":" + tps + ",\"players\":" + players + "}";
        HttpRequest request = HttpRequest.newBuilder(url).timeout(Duration.ofSeconds(8))
            .header("Authorization","Bearer " + token).header("Content-Type","application/json")
            .POST(HttpRequest.BodyPublishers.ofString(body)).build();
        pending.set(true);
        http.sendAsync(request, HttpResponse.BodyHandlers.discarding()).whenComplete((res, err) -> {
            pending.set(false);
            if ((err != null || res.statusCode() != 204) && System.currentTimeMillis() >= nextWarning) {
                nextWarning = System.currentTimeMillis() + 60000;
                getLogger().warning("Feed rejected or unreachable. Check HTTPS, clock, server assignment and feed token.");
            }
        });
    }
    @Override public void onDisable() {
        if (http != null) http.shutdownNow();
    }
}
