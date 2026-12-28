package application

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"time"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

type studentCurrentFingerprintReader interface {
	StudentCurrentFingerprint(context.Context, string, string, time.Time) (realtime.StudentCurrentFingerprint, error)
}

type StudentCurrentResult struct {
	State      *realtime.StudentState
	StateToken string
	Unchanged  bool
	ServerNow  time.Time
}

func (s *Service) currentToken(actorID, sessionID, digest string) string {
	mac := hmac.New(sha256.New, s.pinSecret)
	_, _ = mac.Write([]byte("classroom-current-v1\x00" + actorID + "\x00" + sessionID + "\x00" + digest))
	return hex.EncodeToString(mac.Sum(nil))
}

// StudentCurrent always authorizes the request before consulting a token. A
// token only permits omitting an unchanged projection; it is never a credential.
// Full reads are bracketed by fingerprints so a concurrent answer/publication
// cannot associate an older mixed projection with a newer token. If the
// revision changes during assembly, retry the ordinary full read once without
// issuing a token. Historical terminal reads retain their existing semantics.
func (s *Service) StudentCurrent(ctx context.Context, actor identity.User, sessionID, prior string) (StudentCurrentResult, error) {
	full := func() (StudentCurrentResult, error) {
		state, err := s.StudentState(ctx, actor, sessionID)
		if err != nil {
			return StudentCurrentResult{}, err
		}
		return StudentCurrentResult{State: &state}, nil
	}
	reader, ok := s.repo.(studentCurrentFingerprintReader)
	if !ok || len(s.pinSecret) == 0 {
		return full()
	}
	session, err := s.authorizedStudentSession(ctx, actor, sessionID)
	if err != nil {
		return StudentCurrentResult{}, err
	}
	load := func() (StudentCurrentResult, error) {
		state, err := s.studentStateForSession(ctx, actor, session)
		if err != nil {
			return StudentCurrentResult{}, err
		}
		return StudentCurrentResult{State: &state}, nil
	}
	if session.Status != realtime.SessionLive {
		return load()
	}
	now := s.now().UTC()
	before, err := reader.StudentCurrentFingerprint(ctx, session.ID, actor.ID, now)
	if err != nil {
		return load()
	}
	if before.Status != session.Status || before.Revision != session.Revision {
		return full()
	}
	token := s.currentToken(actor.ID, session.ID, before.Digest)
	if len(prior) == len(token) && hmac.Equal([]byte(prior), []byte(token)) {
		return StudentCurrentResult{Unchanged: true, StateToken: token, ServerNow: now}, nil
	}
	out, err := load()
	if err != nil {
		return StudentCurrentResult{}, err
	}
	after, err := reader.StudentCurrentFingerprint(ctx, session.ID, actor.ID, s.now().UTC())
	if err == nil {
		if after == before {
			out.StateToken = token
		} else {
			return full()
		}
	}
	return out, nil
}
