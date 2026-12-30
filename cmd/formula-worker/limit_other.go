//go:build !linux

package main

// Prototype is fail-closed where its tested OS resource guard is unavailable.
func limitWorker() bool { return false }
