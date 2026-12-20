#!/usr/bin/env bash
# Opens the player in a pane at the right. The music goes on without the pane.

COLUMNS_OF_PLAYER=56
COLUMNS_LEFT_FOR_WORK=20

# tmux gives `#` and `%` a meaning of their own, and song titles can have them.
say() {
  local text=${1//#/##}
  tmux display-message "${text//%/%%}"
}

window_of() { tmux display-message -p -t "$1" '#{window_id}' 2>/dev/null; }

has_room() { [ "$(tmux display-message -p -t "$1" '#{window_width}')" -gt $((COLUMNS_OF_PLAYER + COLUMNS_LEFT_FOR_WORK)) ]; }

player_pane() {
  local pane
  pane=$(tmux show-option -gqv @streetvoice-pane)
  [ -n "$pane" ] && [ "$(tmux display-message -p -t "$pane" '#{pane_id}' 2>/dev/null)" = "$pane" ] && echo "$pane"
}

player_command() {
  local command
  command=$(tmux show-option -gqv @streetvoice-command)
  command=${command:-streetvoice-cli}
  if command -v "${command%% *}" >/dev/null; then
    echo "$command"
  else
    say "找不到 ${command%% *}，請先執行 npm install -g streetvoice-cli"
    return 1
  fi
}

open_in() {
  local window=$1 command
  command=$(player_command) || return 0
  tmux set-option -g @streetvoice-pane \
    "$(tmux split-window -h -f -l "$COLUMNS_OF_PLAYER" -t "$window" -P -F '#{pane_id}' "$command")"
}

move_to() {
  local window=$1 pane=$2
  tmux join-pane -h -f -l "$COLUMNS_OF_PLAYER" -s "$pane" -t "$window"
}

close() {
  local pane=$1
  # tmux ends a session with its last pane, which would throw the person out.
  if [ "$(tmux display-message -p -t "$pane" '#{session_windows} #{window_panes}')" = '1 1' ]; then
    tmux split-window -d -t "$pane"
  fi
  tmux kill-pane -t "$pane"
}

toggle_in() {
  local window=$1 pane
  pane=$(player_pane)
  if [ -n "$pane" ] && [ "$(window_of "$pane")" = "$window" ]; then close "$pane"
  elif ! has_room "$window"; then say '這個視窗太窄，放不下播放器'
  elif [ -z "$pane" ]; then open_in "$window"
  else move_to "$window" "$pane"
  fi
}

ask_player() {
  local command
  command=$(player_command) || return 0
  say "$(sh -c "$command $1" 2>&1)"
}

case "$1" in
  toggle) toggle_in "$(window_of "$2")" ;;
  pause | next) ask_player "$1" ;;
esac
