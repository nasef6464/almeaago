package application

import (
	"context"
	"fmt"
	"regexp"
	"sort"
	"strings"

	communication "github.com/nasef6464/almeaago/internal/communication/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

var templateKeyPattern = regexp.MustCompile("^[A-Za-z0-9_.-]{2,80}$")
var variableNamePattern = regexp.MustCompile("^[A-Za-z0-9_.-]{1,80}$")
var templateVariablePattern = regexp.MustCompile("\\{\\{\\s*([A-Za-z0-9_.-]+)\\s*\\}\\}")

func normalizeTemplateWrite(write communication.TemplateWrite) (communication.TemplateWrite, error) {
	write.Key = strings.TrimSpace(write.Key)
	write.Name = strings.TrimSpace(write.Name)
	write.Subject = strings.TrimSpace(write.Subject)
	write.Title = strings.TrimSpace(write.Title)
	write.Body = strings.TrimSpace(write.Body)
	if !templateKeyPattern.MatchString(write.Key) ||
		charLen(write.Name) < 2 || charLen(write.Name) > 160 ||
		!communication.ValidChannel(write.Channel) ||
		charLen(write.Subject) > 220 ||
		charLen(write.Title) < 2 || charLen(write.Title) > 220 ||
		charLen(write.Body) < 2 || charLen(write.Body) > 4000 ||
		write.ExpectedRevision < 0 {
		return communication.TemplateWrite{}, ErrInvalidInput
	}

	seen := make(map[string]struct{}, len(write.Variables))
	variables := make([]string, 0, len(write.Variables))
	for _, raw := range write.Variables {
		value := strings.TrimSpace(raw)
		if !variableNamePattern.MatchString(value) {
			return communication.TemplateWrite{}, ErrInvalidInput
		}
		if _, exists := seen[value]; exists {
			continue
		}
		seen[value] = struct{}{}
		variables = append(variables, value)
	}
	if len(variables) > 50 {
		return communication.TemplateWrite{}, ErrInvalidInput
	}
	sort.Strings(variables)
	write.Variables = variables
	return write, nil
}

func (s *Service) AdminTemplates(
	ctx context.Context,
	actor identity.User,
	page, limit int,
) (communication.TemplatePage, error) {
	if requireAdmin(actor) != nil {
		return communication.TemplatePage{}, ErrForbidden
	}
	page, limit, err := normalizePage(page, limit, 100)
	if err != nil {
		return communication.TemplatePage{}, err
	}
	return s.repo.ListTemplates(ctx, page, limit)
}

func (s *Service) UpsertTemplate(
	ctx context.Context,
	actor identity.User,
	write communication.TemplateWrite,
) (communication.Template, error) {
	if requireAdmin(actor) != nil {
		return communication.Template{}, ErrForbidden
	}
	write, err := normalizeTemplateWrite(write)
	if err != nil {
		return communication.Template{}, err
	}
	return s.repo.UpsertTemplate(ctx, actor.ID, write)
}

func render(source string, variables map[string]any) (string, error) {
	if len(variables) > 100 {
		return "", ErrInvalidInput
	}
	values := make(map[string]string, len(variables))
	for key, value := range variables {
		if !variableNamePattern.MatchString(key) {
			return "", ErrInvalidInput
		}
		switch typed := value.(type) {
		case nil:
			values[key] = ""
		case string:
			values[key] = typed
		case float64, bool:
			values[key] = fmt.Sprint(typed)
		default:
			return "", ErrInvalidInput
		}
	}
	rendered := templateVariablePattern.ReplaceAllStringFunc(source, func(match string) string {
		parts := templateVariablePattern.FindStringSubmatch(match)
		if len(parts) != 2 {
			return ""
		}
		return values[parts[1]]
	})
	return strings.TrimSpace(rendered), nil
}
