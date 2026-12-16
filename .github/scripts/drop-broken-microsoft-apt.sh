#!/usr/bin/env bash
set -euo pipefail

# Hosted Ubuntu runners currently ship a Microsoft apt source that serves an
# invalid InRelease signature/403. Playwright's --with-deps and our direct
# apt-get calls run apt-get update, so remove only packages.microsoft.com
# entries on the ephemeral runner before any apt operation.
shopt -s nullglob
for file in /etc/apt/sources.list.d/*; do
  if [ -f "$file" ] && grep -q 'packages.microsoft.com' "$file" 2>/dev/null; then
    echo "Removing broken apt source: $file"
    sudo rm -f "$file"
  fi
done

if [ -f /etc/apt/sources.list ] && grep -q 'packages.microsoft.com' /etc/apt/sources.list 2>/dev/null; then
  sudo sed -i '/packages\.microsoft\.com/d' /etc/apt/sources.list
fi
