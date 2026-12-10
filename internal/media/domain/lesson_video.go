package domain

import "strings"

// IsLessonVideoAsset recognizes only active, private course video objects.
// A general private asset or a matching MIME type alone is not sufficient.
func IsLessonVideoAsset(asset Asset) bool {
	return asset.Status == StatusActive && asset.PublicURL == "" &&
		strings.HasPrefix(asset.ObjectKey, "courses/videos/") &&
		(asset.MimeType == "video/mp4" || asset.MimeType == "video/webm")
}

// CanAttachLessonVideo permits a non-admin to link only their own upload.
// Admin authority must be determined by the trusted server, not the request.
func CanAttachLessonVideo(asset Asset, actorUserID string, isAdmin bool) bool {
	return strings.TrimSpace(actorUserID) != "" && IsLessonVideoAsset(asset) &&
		(isAdmin || (asset.CreatedBy != "" && strings.EqualFold(asset.CreatedBy, actorUserID)))
}
