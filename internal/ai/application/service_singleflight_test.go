package application

import (
	"context"
	"errors"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	ai "github.com/nasef6464/almeaago/internal/ai/domain"
)

type flightOutcome struct {
	out ai.QuestionAssistResult
	err error
}

// observingContext signals when a waiting caller has read the shared flight
// from the map and is about to block on it. This lets tests release the
// leader only after every waiter is known to be waiting.
type observingContext struct {
	context.Context
	entered chan struct{}
	once    sync.Once
}

func newObservingContext() *observingContext {
	return &observingContext{
		Context: context.Background(),
		entered: make(chan struct{}),
	}
}

func (c *observingContext) Done() <-chan struct{} {
	c.once.Do(func() { close(c.entered) })
	return c.Context.Done()
}

func waitForFlightWaiters(t *testing.T, waiters []*observingContext) {
	t.Helper()
	timeout := time.After(5 * time.Second)
	for i, waiter := range waiters {
		select {
		case <-waiter.entered:
		case <-timeout:
			t.Fatalf("waiter %d never joined the in-flight request", i)
		}
	}
}

func newFlightService() *Service {
	return &Service{flights: map[string]*assistFlight{}}
}

func flightCount(service *Service) int {
	service.mu.Lock()
	defer service.mu.Unlock()
	return len(service.flights)
}

func TestDoSingleFlightSharesInFlightResult(t *testing.T) {
	service := newFlightService()
	const key = "assist:shared-flight"
	const waiterCount = 8

	started := make(chan struct{})
	release := make(chan struct{})
	var calls atomic.Int32

	leaderDone := make(chan error, 1)
	go func() {
		_, err := service.doSingleFlight(context.Background(), key, func() (ai.QuestionAssistResult, error) {
			calls.Add(1)
			close(started)
			<-release
			return ai.QuestionAssistResult{Text: "shared answer"}, nil
		})
		leaderDone <- err
	}()
	<-started

	waiters := make([]*observingContext, waiterCount)
	outcomes := make(chan flightOutcome, waiterCount)
	for i := 0; i < waiterCount; i++ {
		ctx := newObservingContext()
		waiters[i] = ctx
		go func() {
			out, err := service.doSingleFlight(ctx, key, func() (ai.QuestionAssistResult, error) {
				t.Error("a waiter unexpectedly became the flight leader")
				return ai.QuestionAssistResult{}, nil
			})
			outcomes <- flightOutcome{out: out, err: err}
		}()
	}
	waitForFlightWaiters(t, waiters)
	close(release)

	select {
	case err := <-leaderDone:
		if err != nil {
			t.Fatalf("leader returned error: %v", err)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("leader did not finish")
	}

	for i := 0; i < waiterCount; i++ {
		select {
		case outcome := <-outcomes:
			if outcome.err != nil {
				t.Errorf("waiter returned error: %v", outcome.err)
			}
			if outcome.out.Text != "shared answer" {
				t.Errorf("waiter text = %q, want %q", outcome.out.Text, "shared answer")
			}
		case <-time.After(5 * time.Second):
			t.Fatalf("waiter %d hung waiting for the shared flight", i)
		}
	}
	if got := calls.Load(); got != 1 {
		t.Fatalf("flight function called %d times, want 1", got)
	}
	if got := flightCount(service); got != 0 {
		t.Fatalf("flights map has %d entries after completion, want 0", got)
	}
}

func TestDoSingleFlightPanicUnblocksWaitersAndCleansUp(t *testing.T) {
	service := newFlightService()
	const key = "assist:panicking-flight"
	const waiterCount = 8
	const panicValue = "provider call panicked"

	started := make(chan struct{})
	release := make(chan struct{})
	leaderPanic := make(chan any, 1)
	go func() {
		defer func() { leaderPanic <- recover() }()
		_, _ = service.doSingleFlight(context.Background(), key, func() (ai.QuestionAssistResult, error) {
			close(started)
			<-release
			panic(panicValue)
		})
	}()
	<-started

	waiters := make([]*observingContext, waiterCount)
	outcomes := make(chan flightOutcome, waiterCount)
	for i := 0; i < waiterCount; i++ {
		ctx := newObservingContext()
		waiters[i] = ctx
		go func() {
			out, err := service.doSingleFlight(ctx, key, func() (ai.QuestionAssistResult, error) {
				t.Error("a waiter unexpectedly became the flight leader")
				return ai.QuestionAssistResult{}, nil
			})
			outcomes <- flightOutcome{out: out, err: err}
		}()
	}
	waitForFlightWaiters(t, waiters)

	close(release)

	select {
	case got := <-leaderPanic:
		if got != panicValue {
			t.Fatalf("leader panic = %v, want %q", got, panicValue)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("leader panic was not re-raised")
	}

	for i := 0; i < waiterCount; i++ {
		select {
		case outcome := <-outcomes:
			if !errors.Is(outcome.err, errAssistFlightPanicked) {
				t.Errorf("waiter error = %v, want %v", outcome.err, errAssistFlightPanicked)
			}
			if outcome.out != (ai.QuestionAssistResult{}) {
				t.Errorf("waiter result = %+v, want zero value", outcome.out)
			}
		case <-time.After(5 * time.Second):
			t.Fatalf("waiter %d hung after the leader panicked", i)
		}
	}

	if got := flightCount(service); got != 0 {
		t.Fatalf("flights map has %d entries after panic, want 0", got)
	}

	followUp := make(chan error, 1)
	go func() {
		out, err := service.doSingleFlight(context.Background(), key, func() (ai.QuestionAssistResult, error) {
			return ai.QuestionAssistResult{Text: "after panic"}, nil
		})
		if err == nil && out.Text != "after panic" {
			err = errors.New("follow-up flight returned unexpected result")
		}
		followUp <- err
	}()
	select {
	case err := <-followUp:
		if err != nil {
			t.Fatalf("follow-up flight after panic failed: %v", err)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("key was not reusable after panic (flight entry leaked)")
	}
	if got := flightCount(service); got != 0 {
		t.Fatalf("flights map has %d entries after follow-up flight, want 0", got)
	}
}
