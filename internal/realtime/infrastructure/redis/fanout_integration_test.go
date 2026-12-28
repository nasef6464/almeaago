package redisbus

import (
	"context"
	"fmt"
	"net"
	"os"
	"testing"
	"time"

	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
	"github.com/redis/go-redis/v9"
)

func TestClassroomSharedRedisFanout(t *testing.T) {
	raw := os.Getenv("CLASSROOM_REDIS_TEST_URL")
	if raw == "" {
		t.Skip("requires disposable local Redis")
	}
	opts, err := redis.ParseURL(raw)
	if err != nil {
		t.Fatal(err)
	}
	host, _, err := net.SplitHostPort(opts.Addr)
	if err != nil || !(host == "localhost" || net.ParseIP(host) != nil && net.ParseIP(host).IsLoopback()) {
		t.Fatal("local Redis only")
	}
	client := redis.NewClient(opts)
	defer client.Close()
	bus := New(client)
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	id := fmt.Sprintf("fanout-test-%d", time.Now().UnixNano())
	var subs []realtime.EventSubscription
	defer func() {
		for _, sub := range subs {
			_ = sub.Close()
		}
	}()
	for i := 0; i < 100; i++ {
		sub, err := bus.Subscribe(ctx, id)
		if err != nil {
			t.Fatal(err)
		}
		subs = append(subs, sub)
	}
	num := client.PubSubNumSub(ctx, eventPrefix+id).Val()[eventPrefix+id]
	if num != 1 {
		t.Fatalf("100 sockets must share exactly one Redis subscription, got %d", num)
	}
	other, err := bus.Subscribe(ctx, id+"-other")
	if err != nil {
		t.Fatal(err)
	}
	defer other.Close()
	receive := func(sub realtime.EventSubscription, want string) {
		t.Helper()
		select {
		case event, ok := <-sub.Events():
			if !ok || event.Type != want {
				t.Fatalf("unexpected event %+v", event)
			}
		case <-ctx.Done():
			t.Fatal("fanout delivery timeout")
		}
	}
	if err = bus.Publish(ctx, realtime.StreamEvent{SessionID: id, Type: "question.published"}); err != nil {
		t.Fatal(err)
	}
	for _, sub := range subs {
		receive(sub, "question.published")
	}
	select {
	case event := <-other.Events():
		t.Fatalf("cross-room event %+v", event)
	default:
	}
	for _, sub := range subs[2:] {
		_ = sub.Close()
	}
	// The first socket stops reading; the second should still receive every event.
	for n := 0; n < subscriberBuffer+2; n++ {
		if err = bus.Publish(ctx, realtime.StreamEvent{SessionID: id, Type: "response.updated"}); err != nil {
			t.Fatal(err)
		}
		receive(subs[1], "response.updated")
	}
	select {
	case e := <-subs[0].Errors():
		if e == nil {
			t.Fatal("slow subscriber must close with error")
		}
	case <-ctx.Done():
		t.Fatal("slow subscriber did not close")
	}
	if err = bus.Publish(ctx, realtime.StreamEvent{SessionID: id, Type: "session.ended"}); err != nil {
		t.Fatal(err)
	}
	receive(subs[1], "session.ended")
	_ = subs[1].Close()
	// The Redis room is closed asynchronously when no subscriber remains.
	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) {
		if client.PubSubNumSub(ctx, eventPrefix+id).Val()[eventPrefix+id] == 0 {
			t.Log("100 student sockets share 1 Redis subscription; slow socket isolated; session room released")
			return
		}
		time.Sleep(10 * time.Millisecond)
	}
	t.Fatal("Redis room retained without subscribers")
}

func TestClassroomSixSchoolRedisFanout(t *testing.T) {
	raw := os.Getenv("CLASSROOM_REDIS_TEST_URL")
	if raw == "" {
		t.Skip("requires disposable local Redis")
	}
	opts, err := redis.ParseURL(raw)
	if err != nil {
		t.Fatal(err)
	}
	host, _, err := net.SplitHostPort(opts.Addr)
	if err != nil || !(host == "localhost" || net.ParseIP(host) != nil && net.ParseIP(host).IsLoopback()) {
		t.Fatal("local Redis only")
	}
	client := redis.NewClient(opts)
	defer client.Close()
	bus := New(client)
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	const rooms = 6
	const students = 100
	ids := make([]string, rooms)
	channels := make([]string, rooms)
	subscriptions := make([][]realtime.EventSubscription, rooms)
	defer func() {
		for _, list := range subscriptions {
			for _, sub := range list {
				_ = sub.Close()
			}
		}
	}()
	start := time.Now()
	for room := 0; room < rooms; room++ {
		ids[room] = fmt.Sprintf("school-scale-%d-%d", start.UnixNano(), room)
		channels[room] = eventPrefix + ids[room]
		for i := 0; i < students; i++ {
			sub, e := bus.Subscribe(ctx, ids[room])
			if e != nil {
				t.Fatal(e)
			}
			subscriptions[room] = append(subscriptions[room], sub)
		}
	}
	counts, err := client.PubSubNumSub(ctx, channels...).Result()
	if err != nil {
		t.Fatal(err)
	}
	for _, channel := range channels {
		if counts[channel] != 1 {
			t.Fatalf("each room requires one backend subscription, got %d", counts[channel])
		}
	}
	// One distinct publish in each room. Every learner receives only their own
	// room event; Redis has six deliveries, not 600 subscriptions.
	for room, id := range ids {
		if err = bus.Publish(ctx, realtime.StreamEvent{SessionID: id, Type: "question.published", Data: map[string]any{"room": room}}); err != nil {
			t.Fatal(err)
		}
	}
	for room, list := range subscriptions {
		for _, sub := range list {
			select {
			case event := <-sub.Events():
				if event.SessionID != ids[room] {
					t.Fatalf("cross-room fanout: got %s", event.SessionID)
				}
			case <-ctx.Done():
				t.Fatal("school-scale fanout timed out")
			}
		}
	}
	t.Logf("6 synthetic classrooms x 100 subscribers: 600 local deliveries via 6 Redis subscriptions, %s setup+delivery", time.Since(start).Round(time.Millisecond))
}
