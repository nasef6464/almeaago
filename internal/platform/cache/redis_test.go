package cache

import "testing"

func TestOpenOptionalRedisPoolSize(t *testing.T) {
	t.Setenv("REDIS_POOL_SIZE", "16")
	client, err := OpenOptional("redis://127.0.0.1:6379/0")
	if err != nil {
		t.Fatal(err)
	}
	defer client.Close()
	if got := client.Options().PoolSize; got != 16 {
		t.Fatalf("PoolSize = %d, want 16", got)
	}

	t.Setenv("REDIS_POOL_SIZE", "0")
	if _, err := OpenOptional("redis://127.0.0.1:6379/0"); err == nil {
		t.Fatal("REDIS_POOL_SIZE=0 must be rejected")
	}
	t.Setenv("REDIS_POOL_SIZE", "lots")
	if _, err := OpenOptional("redis://127.0.0.1:6379/0"); err == nil {
		t.Fatal("non-integer REDIS_POOL_SIZE must be rejected")
	}
}
