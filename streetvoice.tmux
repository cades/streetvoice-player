#!/usr/bin/env bash
# TPM runs this file when tmux starts.

PANE_SCRIPT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/tmux/pane.sh"

bind_key() {
  local option=$1 default=$2 action=$3 key
  key=$(tmux show-option -gqv "$option")
  key=${key:-$default}
  [ "$key" = none ] || tmux bind-key "$key" run-shell "'$PANE_SCRIPT' $action"
}

bind_key @streetvoice-key S "toggle '#{pane_id}'"
bind_key @streetvoice-pause-key P pause
bind_key @streetvoice-next-key N next
