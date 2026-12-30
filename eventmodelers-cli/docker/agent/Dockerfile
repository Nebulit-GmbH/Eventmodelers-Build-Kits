# Modeling agent driven by Claude Code, OpenCode or Codex (AGENT, default claude).
#
#   docker build -f docker/agent/Dockerfile -t eventmodelers-agent .
#   docker run --rm \
#     -e EVENTMODELERS_TOKEN=... -e EVENTMODELERS_ORGANIZATION_ID=... -e EVENTMODELERS_BOARD_ID=... \
#     -e AGENT=claude -e ANTHROPIC_API_KEY=... \
#     eventmodelers-agent
#
# Build context is eventmodelers-cli/ — the image runs the CLI from this checkout, not from npm.
FROM node:22-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends git curl jq uuid-runtime ca-certificates xz-utils zstd unzip libatomic1 \
 && rm -rf /var/lib/apt/lists/*

# All agent CLIs; AGENT (claude, opencode, codex, gemini, hermes, pi or kiro) picks the one that runs.
# Runs as USER node (below): the agent never needs root, and Claude Code refuses some permission modes as root.
RUN npm install -g @anthropic-ai/claude-code @openai/codex @google/gemini-cli @earendil-works/pi-coding-agent && claude --version && codex --version && gemini --version && pi --version
# OpenCode 2.x from its v2 installer, not npm or the v1 installer: `run --standalone` (which the CLI's
# opencode preset passes) doesn't exist in the 1.x line that both of those still ship.
RUN curl -fsSL https://opencode.ai/v2/install | bash -s -- --no-modify-path \
 && cp /root/.opencode/bin/opencode /usr/local/bin/opencode \
 && opencode run --help | grep -q -- --standalone

WORKDIR /opt/eventmodelers-cli
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY cli.js ./
COPY lib ./lib
COPY extensions ./extensions
COPY shared ./shared
COPY stacks ./stacks
RUN npm link

# The agent works against the board over MCP/REST; /workspace only holds the modeling kit and
# the skills exposed to OpenCode and Codex.
RUN mkdir /workspace && chown node:node /workspace
USER node
WORKDIR /workspace

# Hermes Agent (Nous Research) installs per user into ~/.hermes, so it runs as node. The installer also
# fetches Chromium and ffmpeg (~0.9 GB) for browser and media tools; headless board work needs neither.
# Its MCP servers live in ~/.hermes/config.yaml (there is no project-level file), so the eventmodelers
# server is written there with env references only: nothing secret is baked in.
RUN curl -fsSL https://hermes-agent.nousresearch.com/install.sh | bash \
 && rm -rf /home/node/.hermes/tools/chromium-* /home/node/.hermes/tools/ffmpeg-* /home/node/.hermes/.env \
 && printf 'mcp_servers:\n  eventmodelers:\n    url: "${EVENTMODELERS_BASE_URL}/mcp"\n    headers:\n      x-token: "${EVENTMODELERS_TOKEN}"\n' >> /home/node/.hermes/config.yaml \
 && /home/node/.local/bin/hermes --version
ENV PATH=/home/node/.local/bin:$PATH

# Kiro CLI installs per user into ~/.local/bin (already on PATH). Headless auth is KIRO_API_KEY (Kiro Pro and up),
# forwarded from the caller's shell at run time: nothing is baked in. KIRO_CLI_SKIP_SETUP skips the interactive
# first-run setup; unzip above is what the installer needs.
RUN curl -fsSL https://cli.kiro.dev/install | KIRO_CLI_SKIP_SETUP=1 bash \
 && kiro-cli --version
# init asks where credentials come from; 4 = skip, they arrive through the environment at run time.
RUN printf '4\n' | eventmodelers init --modeling && eventmodelers init-agents --hosts opencode && eventmodelers init-agents --hosts codex

# The container is the sandbox: Codex runs without its own (see resolveAgentPreset in cli.js).
ENV EVENTMODELERS_CODEX_NO_SANDBOX=1 EVENTMODELERS_NO_UPDATE_CHECK=1 AGENT=claude

# No credential is ever baked in: init skips it, and nothing in the build context carries one
# (.dockerignore, plus COPY of named paths only). Pass them with `docker run --env-file`.
# Board access: EVENTMODELERS_TOKEN, _ORGANIZATION_ID, _BOARD_ID (and _BASE_URL for a self-hosted platform).
# Agent auth: ANTHROPIC_API_KEY or CLAUDE_CODE_OAUTH_TOKEN (claude), OPENAI_API_KEY (codex), or the key the
# chosen OpenCode model needs (opencode). Extra args are passed to `run`, e.g. `--model gpt-5-codex` or `--worker`.
COPY docker/entrypoint-agent.sh /usr/local/bin/agent-entrypoint
USER root
RUN chmod +x /usr/local/bin/agent-entrypoint
USER node
ENTRYPOINT ["agent-entrypoint"]
