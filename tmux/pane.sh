#!/usr/bin/env bash
# Opens the player in a pane at the right. Hiding it moves the pane to a session of its own, where the music goes on.

HIDDEN_SESSION=streetvoice
COLUMNS_OF_PLAYER=56
COLUMNS_LEFT_FOR_WORK=20
THIS_SCRIPT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/$(basename "${BASH_SOURCE[0]}")"

say() { tmux display-message "$1"; }

window_of() { tmux display-message -p -t "$1" '#{window_id}' 2>/dev/null; }

has_room() { [ "$(tmux display-message -p -t "$1" '#{window_width}')" -gt $((COLUMNS_OF_PLAYER + COLUMNS_LEFT_FOR_WORK)) ]; }

player_pane() {
  local pane
  pane=$(tmux show-option -gqv @streetvoice-pane)
  [ -n "$pane" ] && [ "$(tmux display-message -p -t "$pane" '#{pane_id}' 2>/dev/null)" = "$pane" ] && echo "$pane"
}

start_in() {
  local window=$1 command pane
  command=$(tmux show-option -gqv @streetvoice-command)
  command=${command:-streetvoice-cli}
  if ! command -v "${command%% *}" >/dev/null; then
    say "找不到 ${command%% *}，請先執行 npm install -g streetvoice-cli"
    return
  fi
  pane=$(tmux split-window -h -f -l "$COLUMNS_OF_PLAYER" -t "$window" -e "STREETVOICE_PANE_SCRIPT=$THIS_SCRIPT" \
    -P -F '#{pane_id}' "$command")
  tmux set-option -g @streetvoice-pane "$pane"
}

show_in() {
  local window=$1 pane=$2
  tmux join-pane -h -f -l "$COLUMNS_OF_PLAYER" -s "$pane" -t "$window"
}

hide() {
  local pane=$1 placeholder=
  [ "$(tmux display-message -p -t "$pane" '#{session_name}')" != "$HIDDEN_SESSION" ] || return 0
  # tmux ends a session with its last pane, which would throw the person out.
  if [ "$(tmux display-message -p -t "$pane" '#{session_windows} #{window_panes}')" = '1 1' ]; then
    tmux split-window -d -t "$pane"
  fi
  if ! tmux has-session -t "=$HIDDEN_SESSION" 2>/dev/null; then
    placeholder=$(tmux new-session -d -s "$HIDDEN_SESSION" -P -F '#{window_id}' cat)
  fi
  tmux break-pane -d -n StreetVoice -s "$pane" -t "=$HIDDEN_SESSION:"
  [ -z "$placeholder" ] || tmux kill-window -t "$placeholder"
}

toggle_in() {
  local window=$1 pane
  pane=$(player_pane)
  if [ -n "$pane" ] && [ "$(window_of "$pane")" = "$window" ]; then hide "$pane"
  elif ! has_room "$window"; then say '這個視窗太窄，放不下播放器'
  elif [ -z "$pane" ]; then start_in "$window"
  else show_in "$window" "$pane"
  fi
}

press() {
  local pane
  if pane=$(player_pane); then tmux send-keys -t "$pane" "$1"; else say '播放器還沒打開'; fi
}

case "$1" in
  toggle) toggle_in "$(window_of "$2")" ;;
  hide) pane=$(player_pane) && hide "$pane" ;;
  pause) press M-k ;;
  next) press M-l ;;
esac
