# Use Ubuntu 22.04 as base image
FROM ubuntu:22.04

# Avoid prompts from apt
ENV DEBIAN_FRONTEND=noninteractive

# Install basic system dependencies
RUN apt-get update && apt-get install -y \
    curl \
    wget \
    git \
    build-essential \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# Install Node.js 20 (LTS)
RUN curl -fsSL https://deb.nodesource.com/setup_20.x | bash - \
    && apt-get install -y nodejs

# Create vscode user
RUN useradd -m -s /bin/bash vscode \
    && usermod -aG sudo vscode \
    && echo "vscode ALL=(ALL) NOPASSWD:ALL" >> /etc/sudoers

# Switch to vscode user
USER vscode
WORKDIR /home/vscode

# uvのインストール（Pythonパッケージ管理）
RUN curl -LsSf https://astral.sh/uv/install.sh | sh \
 && /root/.local/bin/uv --version

# Serenaのインストール
RUN /root/.local/bin/uv venv /opt/serena-venv \
 && /root/.local/bin/uv pip install --python /opt/serena-venv/bin/python serena


# 1Password CLIのインストール
RUN curl -sS https://downloads.1password.com/linux/keys/1password.asc | gpg --dearmor --output /usr/share/keyrings/1password-archive-keyring.gpg \
 && echo 'deb [arch=arm64 signed-by=/usr/share/keyrings/1password-archive-keyring.gpg] https://downloads.1password.com/linux/debian/arm64 stable main' | tee /etc/apt/sources.list.d/1password.list \
 && apt-get update \
 && apt-get install -y 1password-cli \
 && ln -sf /usr/bin/op /usr/local/bin/op

# Install Bun for vscode user
RUN curl -fsSL https://bun.sh/install | bash -s "bun-v1.1.0"
ENV PATH="/home/vscode/.bun/bin:$PATH"

# Set up workspace directory
RUN mkdir -p /workspace
WORKDIR /workspace

# Keep container running
CMD ["sleep", "infinity"]