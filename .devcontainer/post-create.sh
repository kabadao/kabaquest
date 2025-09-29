#!/bin/bash

# Post-create script for KabaQuest devcontainer
set -e

echo "🚀 Setting up KabaQuest development environment (image-based)..."

# Ensure we're in the workspace directory
cd /workspace

#!/usr/bin/env bash

# Ensure Node.js 20, Bun, and Stellar CLI are available (install if missing)
set -euo pipefail

if ! command -v curl >/dev/null 2>&1; then
  echo "📦 Installing curl..."
  sudo apt-get update -y
  sudo apt-get install -y curl ca-certificates
fi

if ! command -v node >/dev/null 2>&1; then
  echo "📦 Installing Node.js 20..."
  sudo apt-get update -y
  curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
  sudo apt-get install -y nodejs
fi

if ! command -v bun >/dev/null 2>&1; then
  echo "📦 Installing Bun (latest)..."
  curl -fsSL https://bun.sh/install | bash
  export PATH="$HOME/.bun/bin:$PATH"
  echo 'export PATH="$HOME/.bun/bin:$PATH"' >> "$HOME/.bashrc"
else
  if bun --version | grep -q "^1\.1\.0$"; then
    echo "⬆️  Upgrading Bun from 1.1.0 to latest..."
    curl -fsSL https://bun.sh/install | bash
    export PATH="$HOME/.bun/bin:$PATH"
  fi
fi

# Install uv/uvx for Python-based MCP servers (e.g., serena)
if ! command -v uvx >/dev/null 2>&1; then
  echo "📦 Installing uv (uvx)..."
  curl -LsSf https://astral.sh/uv/install.sh | sh
  export PATH="$HOME/.local/bin:$PATH"
  echo 'export PATH="$HOME/.local/bin:$PATH"' >> "$HOME/.bashrc"
  echo 'export PATH="$HOME/.local/bin:$PATH"' >> "$HOME/.profile"
else
  echo "✅ uvx already installed: $(uvx --version)"
fi

# Ensure uvx is available in current session
export PATH="$HOME/.local/bin:$PATH"
uvx --version || echo "⚠️  uvx installation verification failed"

# Install Codex CLI (OpenAI's coding agent)
if ! command -v codex >/dev/null 2>&1; then
  echo "📦 Installing Codex CLI..."
  # Install globally for the vscode user so PATH resolves
  bun install -g @openai/codex || sudo bun install -g @openai/codex
  echo "✅ Codex CLI installed"
else
  echo "✅ Codex CLI already installed: $(codex --version)"
fi



# Install Cipher MCP server
if ! command -v cipher >/dev/null 2>&1; then
  echo "📦 Installing Cipher MCP server..."
  # Install globally for the vscode user so PATH resolves
  bun install -g @byterover/cipher || sudo bun install -g @byterover/cipher
  echo "✅ Cipher MCP server installed"
else
  echo "✅ Cipher MCP server already installed: $(cipher --version)"
fi

# Install Claude Code (Anthropic's coding agent)
if ! command -v claude-code >/dev/null 2>&1; then
  echo "📦 Installing Claude Code..."
  # Install globally for the vscode user so PATH resolves
  bun install -g @anthropic-ai/claude-code || sudo bun install -g @anthropic-ai/claude-code
  echo "✅ Claude Code installed"
else
  echo "✅ Claude Code already installed: $(claude-code --version)"
fi

# Install Gemini CLI (Google's AI coding agent)
if ! command -v gemini >/dev/null 2>&1; then
  echo "📦 Installing Gemini CLI..."
  # Install globally for the vscode user so PATH resolves
  bun install -g @google/gemini-cli || sudo bun install -g @google/gemini-cli
  echo "✅ Gemini CLI installed"
else
  echo "✅ Gemini CLI already installed: $(gemini --version)"
fi

# Install Cursor CLI (Cursor's AI coding agent)
if ! command -v cursor-agent >/dev/null 2>&1; then
  echo "📦 Installing Cursor CLI..."
  # Install globally for the vscode user so PATH resolves
  curl https://cursor.com/install -fsS | bash
  
  echo "✅ Gemini CLI installed"
else
  echo "✅ Gemini CLI already installed: $(gemini --version)"
fi

# Install CodeRabbit (AI code review tool)
if ! command -v coderabbit >/dev/null 2>&1; then
  echo "📦 Installing CodeRabbit..."
  curl -fsSL https://cli.coderabbit.ai/install.sh | sh
  export PATH="$HOME/.local/bin:$PATH"
  echo 'export PATH="$HOME/.local/bin:$PATH"' >> "$HOME/.bashrc"
  echo 'export PATH="$HOME/.local/bin:$PATH"' >> "$HOME/.profile"
  echo "✅ CodeRabbit installed"
else
  echo "✅ CodeRabbit already installed: $(coderabbit --version)"
fi

# API keys are provided via containerEnv; just verify presence
echo "🔐 Verifying API keys from containerEnv..."
[ -n "${GEMINI_API_KEY:-}" ] && echo "✅ GEMINI_API_KEY present" || echo "⚠️ GEMINI_API_KEY missing"
[ -n "${ANTHROPIC_API_KEY:-}" ] && echo "✅ ANTHROPIC_API_KEY present" || echo "⚠️ ANTHROPIC_API_KEY missing"

# Install Rust toolchain and Stellar CLI via cargo (official method)
if ! command -v cargo >/dev/null 2>&1; then
  echo "🦀 Installing Rust toolchain (rustup)..."
  sudo apt-get update -y
  sudo apt-get install -y build-essential pkg-config libssl-dev
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
  source "$HOME/.cargo/env"
  echo 'source "$HOME/.cargo/env"' >> "$HOME/.bashrc"
fi

if ! command -v stellar >/dev/null 2>&1; then
  echo "🪐 Installing Stellar CLI via cargo..."
  # Ensure system headers for optional features (keyring/hid) are available
  sudo apt-get update -y
  sudo apt-get install -y libdbus-1-dev libudev-dev libusb-1.0-0-dev
  set +e
  cargo install --locked stellar-cli
  INSTALL_EXIT=$?
  if [ "$INSTALL_EXIT" -ne 0 ]; then
    echo "ℹ️  Retrying without optional features (no dbus/hid dependencies)..."
    cargo install --locked stellar-cli --no-default-features || true
  fi
  set -e
fi

if command -v stellar >/dev/null 2>&1; then
  echo "Stellar CLI: $(stellar --version)"
else
  echo "⚠️  Stellar CLI installation did not add to PATH yet; sourcing cargo env..."
  source "$HOME/.cargo/env" || true
  command -v stellar >/dev/null 2>&1 && stellar --version || echo "ℹ️  Run: source ~/.cargo/env"
fi

echo "📦 Installing project dependencies..."
set +e
bun install
INSTALL_EXIT=$?
if [ "$INSTALL_EXIT" -ne 0 ]; then
  echo "🔁 bun install failed. Cleaning cache and retrying..."
  rm -rf node_modules bun.lockb
  bun pm cache rm >/dev/null 2>&1 || true
  bun install
fi
set -e

# Initialize git submodules (passkey-kit)
echo "🔧 Initializing git submodules..."
git submodule update --init --recursive

# Set up environment file if it doesn't exist
if [ ! -f .env ]; then
    echo "📝 Creating .env file from .env.example..."
    cp .env.example .env
    echo "⚠️  Please update .env file with your configuration values"
fi

# Create data directory for PostgreSQL
echo "🗄️  Setting up data directories..."
mkdir -p .data/postgres

# Set up git configuration (if not already set)
if [ -z "$(git config --global user.name)" ]; then
    echo "🔧 Setting up git configuration..."
    git config --global user.name "DevContainer User"
    git config --global user.email "devcontainer@example.com"
fi

# No .env.mcp; environment is injected via containerEnv

# Ensure PATH is properly set for all tools in all shell sessions
echo "🔧 Setting up PATH for all shell sessions..."
echo 'export PATH="/home/vscode/.bun/bin:/home/vscode/.cargo/bin:/home/vscode/.local/bin:$PATH"' >> "$HOME/.bashrc"
echo 'export PATH="/home/vscode/.bun/bin:/home/vscode/.cargo/bin:/home/vscode/.local/bin:$PATH"' >> "$HOME/.profile"
echo 'export PATH="/home/vscode/.bun/bin:/home/vscode/.cargo/bin:/home/vscode/.local/bin:$PATH"' >> "$HOME/.zshrc" 2>/dev/null || true

# Verify basic installations
echo "✅ Verifying installations..."
echo "Bun version: $(bun --version)"
echo "Node version: $(node --version)"

# Verify Docker availability
if command -v docker >/dev/null 2>&1; then
  echo "✅ Docker: $(docker --version)"
  echo "✅ Docker Compose: $(docker compose version)"
else
  echo "⚠️  Docker not found in PATH"
fi

# Verify MCP-related tools
echo "🔧 Verifying MCP tools..."
export PATH="/home/vscode/.bun/bin:/home/vscode/.cargo/bin:/home/vscode/.local/bin:$PATH"

if command -v bunx >/dev/null 2>&1; then
  echo "✅ bunx: $(which bunx)"
else
  echo "⚠️  bunx not found in PATH"
fi

if command -v uvx >/dev/null 2>&1; then
  echo "✅ uvx: $(uvx --version)"
else
  echo "⚠️  uvx not found in PATH"
fi

# Test MCP server installations
echo "🧪 Testing MCP server installations..."

# Test spec-workflow-mcp
if bunx -y @pimzino/spec-workflow-mcp@latest --help >/dev/null 2>&1; then
  echo "✅ spec-workflow-mcp: Ready"
else
  echo "⚠️  spec-workflow-mcp: Installation test failed"
fi

# Test playwright-mcp
if bunx -y @playwright/mcp@latest --help >/dev/null 2>&1; then
  echo "✅ playwright-mcp: Ready"
else
  echo "⚠️  playwright-mcp: Installation test failed"
fi

# Test serena (Python-based MCP)
if uvx --from git+https://github.com/oraios/serena serena-mcp-server --help >/dev/null 2>&1; then
  echo "✅ serena: Ready"
  
  # Create Serena configuration directory
  mkdir -p .serena/contexts
  
  # Check if Serena config exists
  if [ -f .serena/config.toml ]; then
    echo "✅ serena: Configuration file exists"
  else
    echo "⚠️  serena: Configuration file missing (will be created)"
  fi
  
  # Check if custom context exists
  if [ -f .serena/contexts/kabaquest.yml ]; then
    echo "✅ serena: Custom KabaQuest context exists"
  else
    echo "⚠️  serena: Custom context missing (will be created)"
  fi
else
  echo "⚠️  serena: Installation test failed"
fi

# Test Codex CLI
if command -v codex >/dev/null 2>&1; then
  echo "✅ codex: Ready ($(codex --version))"
else
  echo "⚠️  codex: Not found in PATH"
fi

# Test Claude Code
if command -v claude-code >/dev/null 2>&1; then
  echo "✅ claude-code: Ready ($(claude-code --version))"
else
  echo "⚠️  claude-code: Not found in PATH"
fi

# Test Gemini CLI
if command -v gemini >/dev/null 2>&1; then
  echo "✅ gemini: Ready ($(gemini --version))"
else
  echo "⚠️  gemini: Not found in PATH"
fi

# Test CodeRabbit
if command -v coderabbit >/dev/null 2>&1; then
  echo "✅ coderabbit: Ready ($(coderabbit --version))"
else
  echo "⚠️  coderabbit: Not found in PATH"
fi

# Test Cipher MCP
if command -v cipher >/dev/null 2>&1; then
  echo "✅ cipher: Ready ($(cipher --version))"
  
  # Create cipher configuration directory
  mkdir -p .cipher/memories
  
  # Check if cipher config exists
  if [ -f memAgent/cipher.yml ]; then
    echo "✅ cipher: Configuration file exists"
  else
    echo "⚠️  cipher: Configuration file missing (will be created)"
  fi
  
  # Check if API key is available
  if [ -n "${GEMINI_API_KEY}" ]; then
    echo "✅ cipher: GEMINI_API_KEY is available"
  else
    echo "⚠️  cipher: GEMINI_API_KEY not available"
  fi
  
  # Initialize cipher with KabaQuest project knowledge
  echo "🧠 Initializing Cipher with KabaQuest project knowledge..."
  cipher --mode cli << 'EOF' || true
# Store KabaQuest project overview
store_memory "kabaquest-overview" "KabaQuest is a quest platform that integrates Passkey authentication with Stellar blockchain. It uses React frontend, Express.js backend, PostgreSQL database, and Stellar smart contracts for KAS tokens and POAP SBTs."

# Store technology stack information
store_memory "tech-stack" "KabaQuest uses: React 18 + TypeScript + Vite (frontend), Express.js + TypeScript (backend), PostgreSQL + Drizzle ORM (database), Stellar blockchain (Rust contracts), WebAuthn/Passkey authentication via passkey-kit library."

# Store development workflow
store_memory "dev-workflow" "Development workflow: Use bun as package manager, run migrations with 'bun run db:migrate', start dev server with 'bun run dev', deploy contracts with 'stellar contract deploy --wasm <file>', initialize submodules with 'git submodule update --init --recursive'."

# Store authentication flow
store_memory "auth-flow" "Authentication flow: Factory → Registry → Policy contracts deployed on Stellar, passkey-kit p23 branch as submodule, WebAuthn registration/authentication, contract wallet generation, KAS token management."

# Store blockchain integration
store_memory "blockchain-integration" "Blockchain features: KAS token (20,000 total supply), POAP SBT (non-transferable NFT), Stellar CLI for deployment, OpenZeppelin Stellar Contracts 0.4.0, SEP-39 compliance for SBTs."

# Store project structure
store_memory "project-structure" "Project structure: client/ (React SPA), server/ (Express API), contracts/ (Stellar Rust), vendor/passkey-kit/ (submodule), shared/ (TypeScript types), docs/ (documentation), scripts/ (utilities)."

exit
EOF
  echo "✅ cipher: Project knowledge initialized"
  
  # Verify MCP/UI modes (non-blocking)
  if cipher --mode mcp --help >/dev/null 2>&1; then
    echo "✅ cipher mcp: Ready (use 'bun run mcp:cipher' or 'bun run mcp:cipher:agg')"
  else
    echo "⚠️  cipher mcp: '--help' failed"
  fi
  if cipher --mode ui --help >/dev/null 2>&1; then
    echo "✅ cipher ui: Ready (use 'bun run ui:cipher' and open port 1570)"
  else
    echo "⚠️  cipher ui: '--help' failed"
  fi
else
  echo "⚠️  cipher: Not found in PATH"
fi

# Final PATH setup for current session
export PATH="/home/vscode/.bun/bin:/home/vscode/.cargo/bin:/home/vscode/.local/bin:$PATH"

echo "🎉 KabaQuest development environment is ready!"
echo ""
echo "✅ PATH configured for:"
echo "  - bun: $(which bun) ($(bun --version))"
echo "  - stellar: $(which stellar) ($(stellar --version))"
echo "  - uvx: $(which uvx) ($(uvx --version))"
echo ""
echo "Next steps:"
echo "1. Update .env file with your configuration"
echo "2. Start PostgreSQL: docker-compose up -d db"
echo "3. Run migrations: bun run db:migrate"
echo "4. Start development server: bun run dev"
echo ""
echo "MCP Servers configured:"
echo "- spec-workflow: Spec-driven development workflow"
echo "- serena: AI assistant for IDE (KabaQuest context)"
echo "- playwright-mcp: Browser automation"
echo "- OpenZeppelinStellarContracts: Stellar smart contracts"
echo "- cipher: Knowledge management with KabaQuest project knowledge"
echo "- codex: OpenAI's coding agent (terminal-based)"
echo "- claude-code: Anthropic's coding agent (terminal-based)"
echo "- gemini: Google's AI coding agent (terminal-based)"
echo "- coderabbit: AI code review tool (terminal-based)"
echo ""
echo "Cipher has been initialized with KabaQuest project knowledge including:"
echo "- Project overview and technology stack"
echo "- Development workflow and commands"
echo "- Authentication and blockchain integration"
echo "- Project structure and key directories"
echo ""
echo "Happy coding! 🚀"