package redisbus

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

const subscriberBuffer = 32

// One Redis subscription per classroom per API process, with bounded local
// subscribers. Membership/authorization stays at the HTTP stream boundary.
type sessionFanout struct {
	id       string
	ctx      context.Context
	cancel   context.CancelFunc
	ready    chan struct{}
	startErr error
	subs     map[*subscription]struct{}
}
type subscription struct {
	bus    *Bus
	room   *sessionFanout
	events chan realtime.StreamEvent
	errs   chan error
	done   chan struct{}
}

func (s *subscription) Events() <-chan realtime.StreamEvent { return s.events }
func (s *subscription) Errors() <-chan error                { return s.errs }
func (s *subscription) Close() error {
	s.bus.mu.Lock()
	defer s.bus.mu.Unlock()
	s.bus.removeLocked(s, nil)
	return nil
}
func (b *Bus) Subscribe(ctx context.Context, sessionID string) (realtime.EventSubscription, error) {
	if b == nil || b.client == nil || strings.TrimSpace(sessionID) == "" {
		return nil, fmt.Errorf("realtime redis bus unavailable")
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	b.mu.Lock()
	if b.rooms == nil {
		b.rooms = make(map[string]*sessionFanout)
	}
	room := b.rooms[sessionID]
	if room == nil {
		roomCtx, cancel := context.WithCancel(context.Background())
		room = &sessionFanout{id: sessionID, ctx: roomCtx, cancel: cancel, ready: make(chan struct{}), subs: make(map[*subscription]struct{})}
		b.rooms[sessionID] = room
		go b.runRoom(room)
	}
	sub := &subscription{bus: b, room: room, events: make(chan realtime.StreamEvent, subscriberBuffer), errs: make(chan error, 1), done: make(chan struct{})}
	room.subs[sub] = struct{}{}
	b.mu.Unlock()
	select {
	case <-ctx.Done():
		_ = sub.Close()
		return nil, ctx.Err()
	case <-room.ready:
		if room.startErr != nil {
			_ = sub.Close()
			return nil, room.startErr
		}
		if err := ctx.Err(); err != nil {
			_ = sub.Close()
			return nil, err
		}
	}
	go func() {
		select {
		case <-ctx.Done():
			_ = sub.Close()
		case <-sub.done:
		}
	}()
	return sub, nil
}

// All channel closes and sends happen under the same lock. A slow socket
// cannot block classmates; it must reconnect and read its authorized state.
func (b *Bus) removeLocked(sub *subscription, reason error) {
	room := sub.room
	if _, exists := room.subs[sub]; !exists {
		return
	}
	delete(room.subs, sub)
	if reason != nil {
		sub.errs <- reason
	}
	close(sub.events)
	close(sub.errs)
	close(sub.done)
	if len(room.subs) == 0 {
		if b.rooms[room.id] == room {
			delete(b.rooms, room.id)
		}
		room.cancel()
	}
}
func (b *Bus) finishRoom(room *sessionFanout, reason error) {
	b.mu.Lock()
	defer b.mu.Unlock()
	for sub := range room.subs {
		b.removeLocked(sub, reason)
	}
	if b.rooms[room.id] == room {
		delete(b.rooms, room.id)
	}
	room.cancel()
}
func (b *Bus) deliver(room *sessionFanout, event realtime.StreamEvent) {
	b.mu.Lock()
	defer b.mu.Unlock()
	for sub := range room.subs {
		select {
		case sub.events <- event:
		default:
			b.removeLocked(sub, errors.New("realtime subscriber fell behind"))
		}
	}
}
func (b *Bus) runRoom(room *sessionFanout) {
	pubsub := b.client.Subscribe(room.ctx, eventPrefix+room.id)
	defer pubsub.Close()
	startCtx, cancel := context.WithTimeout(room.ctx, 4*time.Second)
	_, err := pubsub.Receive(startCtx)
	cancel()
	room.startErr = err
	close(room.ready)
	if err != nil {
		b.finishRoom(room, err)
		return
	}
	messages := pubsub.Channel()
	defer b.finishRoom(room, errors.New("realtime room disconnected"))
	for {
		select {
		case <-room.ctx.Done():
			return
		case message, ok := <-messages:
			if !ok {
				return
			}
			var event realtime.StreamEvent
			if err := json.Unmarshal([]byte(message.Payload), &event); err != nil {
				b.finishRoom(room, err)
				return
			}
			b.deliver(room, event)
		}
	}
}
