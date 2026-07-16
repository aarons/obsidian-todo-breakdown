#!/bin/bash

# Installs the plugin into an Obsidian vault and starts the watch build.
#
# Usage:
#   ./install.sh                  # installs into ./test-vault (created if missing)
#   ./install.sh /path/to/vault   # installs into an existing vault
#
# The plugin is built into <vault>/.obsidian/plugins/todo-breakdown and rebuilt
# on every source change. Press Ctrl+C to stop watching.

set -o pipefail

# Ensure dependencies are installed (including fs-extra, used by the build script)
echo "Making sure dependencies are installed..."
npm install
if [ $? -ne 0 ]; then
  echo "npm install failed. Please check for errors."
  exit 1
fi

# Determine target vault path
TARGET_VAULT_PATH="test-vault" # Default vault
if [ -n "$1" ]; then
  TARGET_VAULT_PATH="$1"
  echo "Using custom vault path: $TARGET_VAULT_PATH"

  if [ ! -d "$TARGET_VAULT_PATH" ]; then
    echo "Error: vault directory does not exist: $TARGET_VAULT_PATH"
    echo "Double-check the path, or create the vault in Obsidian first."
    exit 1
  fi

  if [ ! -d "$TARGET_VAULT_PATH/.obsidian" ]; then
    echo "Warning: $TARGET_VAULT_PATH has no .obsidian directory yet."
    echo "It doesn't look like an Obsidian vault; continuing anyway (Obsidian will adopt the folder when opened as a vault)."
  fi
else
  echo "Using default vault path: $TARGET_VAULT_PATH"
  if [ ! -d "$TARGET_VAULT_PATH" ]; then
    echo "Creating $TARGET_VAULT_PATH directory..."
    mkdir -p "$TARGET_VAULT_PATH"
  fi

  # Seed a sample note so there's something to test the plugin on
  WELCOME_FILE="$TARGET_VAULT_PATH/welcome.md"
  if [ ! -f "$WELCOME_FILE" ]; then
    echo "Creating $WELCOME_FILE file..."
    {
      echo "# Welcome to Todo Breakdown"
      echo ""
      echo "Highlight the task below, right-click, and choose \"Create task breakdown\":"
      echo ""
      echo "Plan a birthday party for a five year old"
    } > "$WELCOME_FILE"
  fi
fi

# Install the hot-reload community plugin so Obsidian picks up rebuilds automatically.
# The dev build touches a .hotreload file that this plugin watches for.
HOT_RELOAD_REPO="pjeby/hot-reload"
HOT_RELOAD_DIR="$TARGET_VAULT_PATH/.obsidian/plugins/hot-reload"
GITHUB_API_URL="https://api.github.com/repos/$HOT_RELOAD_REPO/releases/latest"

if [ -f "$HOT_RELOAD_DIR/main.js" ] && [ -f "$HOT_RELOAD_DIR/manifest.json" ]; then
  echo "hot-reload plugin already installed. Skipping download."
else
  echo "Fetching latest hot-reload release tag from GitHub API..."
  LATEST_TAG=$(curl -s "$GITHUB_API_URL" | grep '"tag_name":' | sed -E 's/.*"([^"]+)".*/\1/')

  if [ -z "$LATEST_TAG" ]; then
    echo "Warning: could not fetch the latest release tag for $HOT_RELOAD_REPO."
    echo "Falling back to version 0.2.1 (this might be outdated)."
    LATEST_TAG="0.2.1"
  fi

  echo "Installing hot-reload $LATEST_TAG..."
  mkdir -p "$HOT_RELOAD_DIR"
  HOT_RELOAD_BASE_URL="https://github.com/$HOT_RELOAD_REPO/releases/download/$LATEST_TAG"

  if [ ! -f "$HOT_RELOAD_DIR/main.js" ]; then
    curl -sL "$HOT_RELOAD_BASE_URL/main.js" -o "$HOT_RELOAD_DIR/main.js" \
      || echo "Warning: failed to download hot-reload main.js; reload the plugin manually after changes."
  fi
  if [ ! -f "$HOT_RELOAD_DIR/manifest.json" ]; then
    curl -sL "$HOT_RELOAD_BASE_URL/manifest.json" -o "$HOT_RELOAD_DIR/manifest.json" \
      || echo "Warning: failed to download hot-reload manifest.json; reload the plugin manually after changes."
  fi
fi

# Run the development build/watch process defined in esbuild.config.mjs.
# It builds, copies main.js/manifest.json/styles.css into the vault's plugin
# directory, and rebuilds on every change.
echo "Starting development build and watch process for vault: $TARGET_VAULT_PATH..."
echo "Remember to enable both 'Hot Reload' and 'Todo Breakdown' in Obsidian's community plugin settings."
TARGET_VAULT_PATH="$TARGET_VAULT_PATH" npm run dev
