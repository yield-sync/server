#!/usr/bin/env bash
set -euo pipefail

SESSION="yield-sync"
ROOT="${YIELD_SYNC_ROOT:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)}"
COMMAND="${YIELD_SYNC_COMMAND:-cargo run}"

# Same as the deploy order: server creates the database, then each service needs the ones before it
SERVICES=(
	server
	service-asset
	service-security
	service-cryptocurrency
	service-candle
	service-portfolio
)

if [[ "${1:-}" == "kill" ]]; then
	tmux kill-session -t "$SESSION" 2>/dev/null && echo "Killed $SESSION" || echo "$SESSION isn't running"
	exit 0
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

	tmux new-session -d -s "$SESSION" -n services -c "$ROOT/${SERVICES[0]}"
	tmux set-option -t "$SESSION" pane-border-status top
	tmux set-option -t "$SESSION" pane-border-format " #{pane_title} "
	tmux select-pane -t "$SESSION:services.0" -T "${SERVICES[0]}"
	tmux send-keys -t "$SESSION:services.0" "$COMMAND" Enter

	for service in "${SERVICES[@]:1}"; do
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
