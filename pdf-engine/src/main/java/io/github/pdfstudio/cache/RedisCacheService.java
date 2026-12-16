package io.github.pdfstudio.cache;

import io.quarkus.redis.datasource.RedisDataSource;
import io.quarkus.redis.datasource.value.ValueCommands;
import jakarta.annotation.PostConstruct;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.inject.Instance;
import jakarta.inject.Inject;

import java.time.Duration;
import java.util.Optional;

/**
 * Optional Redis cache wrapper that degrades gracefully when Redis is unavailable
 * (e.g., in standalone %test runs without a Redis container).
 */
@ApplicationScoped
public class RedisCacheService {

    @Inject
    Instance<RedisDataSource> redisDataSource;

    private ValueCommands<String, String> values;

    @PostConstruct
    void init() {
        try {
            if (redisDataSource != null && redisDataSource.isResolvable()) {
                values = redisDataSource.get().value(String.class);
            }
        } catch (Exception ignored) {
            values = null;
        }
    }

    public void set(String key, String value, Duration ttl) {
        if (values == null) return;
        try {
            values.setex(key, ttl.toSeconds(), value);
        } catch (Exception ignored) {
        }
    }

    public Optional<String> get(String key) {
        if (values == null) return Optional.empty();
        try {
            return Optional.ofNullable(values.get(key));
        } catch (Exception ignored) {
            return Optional.empty();
        }
    }

    public void delete(String key) {
        if (values == null) return;
        try {
            redisDataSource.get().key().del(key);
        } catch (Exception ignored) {
        }
    }
}
