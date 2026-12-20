#!/usr/bin/env bash
set -euo pipefail

SESSION="yield-sync"
SCRIPT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/$(basename "${BASH_SOURCE[0]}")"
ROOT="${YIELD_SYNC_ROOT:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)}"
COMMAND="${YIELD_SYNC_COMMAND:-cargo run}"

# Deploy order; server isn't here (run it yourself first, it creates the database)
SERVICES=(
	service-asset
	service-security
	service-cryptocurrency
	service-candle
	service-portfolio
)

# Local ports from server's .env.example
HEALTH_CHECKS=(
	server:8080
	service-asset:8081
	service-security:8082
	service-cryptocurrency:8083
	service-candle:8084
	service-portfolio:8085
)

if [[ "${1:-}" == "kill" ]]; then
	tmux kill-session -t "$SESSION" 2>/dev/null && echo "Killed $SESSION" || echo "$SESSION isn't running"
	exit 0
fi

if [[ "${1:-}" == "health" ]]; then
	while true; do
		output="Yield Sync health  $(date +%H:%M:%S)\n\n"

		for check in "${HEALTH_CHECKS[@]}"; do
			name="${check%%:*}"
			port="${check##*:}"
			code=$(curl -s -o /dev/null -w "%{http_code}" --max-time 2 "http://localhost:$port/" || true)

			if [[ "$code" == "000" ]]; then
				status="\e[31mDOWN\e[0m"
			else
				status="\e[32mUP\e[0m"
			fi

			output+="$(printf "  %-24s :%-6s %b" "$name" "$port" "$status")\n"
		done

		clear
		printf "%b" "$output"
		sleep 10
	done
fi

if ! tmux has-session -t "$SESSION" 2>/dev/null; then
	for service in "${SERVICES[@]}"; do
		if [[ ! -d "$ROOT/$service" ]]; then
			echo "Missing repo: $ROOT/$service (set YIELD_SYNC_ROOT to the folder holding your repos)" >&2
			exit 1
		fi
	done

	for service in "${SERVICES[@]}"; do
		if [[ -f "$ROOT/$service/Cargo.toml" ]]; then
			echo "==> Building $service"
			(cd "$ROOT/$service" && cargo build) || { echo "Build failed: $service" >&2; exit 1; }
		fi
	done

	tmux new-session -d -s "$SESSION" -n services -c "$ROOT"
	tmux set-option -t "$SESSION" pane-border-status top
	tmux set-option -t "$SESSION" pane-border-format " #{pane_title} "
	tmux select-pane -t "$SESSION:services.0" -T "health"
	tmux send-keys -t "$SESSION:services.0" "'$SCRIPT' health" Enter

	for service in "${SERVICES[@]}"; do
		pane_id=$(tmux split-window -t "$SESSION:services" -c "$ROOT/$service" -P -F "#{pane_id}")
		tmux select-layout -t "$SESSION:services" tiled

		tmux select-pane -t "$pane_id" -T "$service"
		tmux send-keys -t "$pane_id" "$COMMAND" Enter
	done

	tmux select-layout -t "$SESSION:services" tiled
	tmux select-pane -t "$SESSION:services.0"
fi

if [[ -n "${TMUX:-}" ]]; then
	tmux switch-client -t "$SESSION"
else
	tmux attach -t "$SESSION"
fi
