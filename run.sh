#!/usr/bin/env bash
# Checks everything and starts the game, on Linux and Mac (bash 3.2). Windows: run.cmd.
#   ./run.sh        play with real images
#   ./run.sh mock   practise with fake images, free
cd "$(dirname "$0")" || exit 1
export PATH="$HOME/.bun/bin:$PATH"

good() { printf '\e[32m ✔ \e[0m%s\n' "$*"; }
warn() { printf '\e[33m ! \e[0m%s\n' "$*"; }
stop() { printf '\e[31m ✘ %s\e[0m\n' "$*"; exit 1; }
# Yes when you just press Enter.
yes() { local a; read -rp "   $1 [Y/n] " a; [[ ! $a =~ ^[nN] ]]; }
mac=; [[ $(uname) == Darwin ]] && mac=1
# How to install a package on this system.
install() {
  if [[ $mac ]]; then echo "brew install $1"
  elif command -v pacman >/dev/null; then echo "sudo pacman -S --needed $1"
  elif command -v dnf >/dev/null; then echo "sudo dnf install $1"
  elif command -v zypper >/dev/null; then echo "sudo zypper install $1"
  else echo "sudo apt install $1"; fi
}
setting() { grep -s "^$1=" .env | tail -1 | cut -d= -f2- | tr -d "\"' \r"; }

mock=
case ${1:-} in
  "") ;;
  mock) mock=1 ;;
  *) stop "Use ./run.sh or ./run.sh mock" ;;
esac
printf '\n🍌 Bananen tegen de Mensheid\n\n'

# ---------- Bun and packages ----------
command -v curl >/dev/null || stop "curl is missing: $(install curl)"
if ! command -v bun >/dev/null; then
  warn "Bun is not installed."
  yes "Install it now from bun.sh?" || stop "The game needs Bun."
  command -v unzip >/dev/null || $(install unzip) || stop "Bun needs unzip to install."
  curl -fsSL https://bun.sh/install | bash
  command -v bun >/dev/null || stop "Installing Bun failed."
fi
if out=$(bun install --frozen-lockfile 2>&1); then good "Bun $(bun --version) and packages"
elif [[ -d node_modules/react && -d node_modules/sharp ]]; then warn "Could not check the packages (no internet?). Using what is here."
else echo "$out"; stop "Installing the packages failed. Is there internet?"; fi

# ---------- announcer audio ----------
# Without Git LFS a clone has small text files in place of the clips.
no_audio() { grep -rlqI "git-lfs.github.com" assets/voice 2>/dev/null; }
if no_audio && git lfs version >/dev/null 2>&1; then git lfs install --local >/dev/null; git lfs pull; fi
if no_audio; then warn "The announcer is silent: install git-lfs ($(install git-lfs)) and start again."; else good "Announcer audio"; fi

# ---------- OpenRouter key ----------
[[ -f .env ]] || cp .env.example .env
chmod 600 .env
ask_key() {
  local key
  echo "   Paste your OpenRouter key (openrouter.ai/keys). You will not see it while pasting."
  read -rsp "   Key: " key; echo
  key=${key//[[:space:]]/}
  [[ $key =~ ^sk-or-[A-Za-z0-9_-]+$ ]] || { warn "That is not an OpenRouter key: it starts with sk-or-"; return 1; }
  { echo "OPENROUTER_API_KEY=$key"; grep -v '^OPENROUTER_API_KEY=' .env; } > .env.tmp && chmod 600 .env.tmp && mv .env.tmp .env
}
# Prints the HTTP status, then the answer. The key goes through stdin so it is not in the process list.
openrouter() { printf 'header = "Authorization: Bearer %s"\n' "$(setting OPENROUTER_API_KEY)" | curl -sS -m 15 -K - -w '\n%{http_code}' "https://openrouter.ai/api/v1/$1" 2>/dev/null; }
if [[ $mock ]]; then
  good "Practice mode: fake images, free"
else
  unset OPENROUTER_API_KEY # .env decides
  if [[ $(setting MOCK_IMAGES) == 1 ]]; then warn "MOCK_IMAGES=1 in .env is ignored: use ./run.sh mock to practise."; fi
  export MOCK_IMAGES=0
  for try in 1 2 3; do
    [[ $(setting OPENROUTER_API_KEY) ]] || ask_key || continue
    answer=$(openrouter key); status=${answer##*$'\n'}
    if [[ $status == 200 ]]; then
      good "OpenRouter key works"
      left=$(bun -e 'try { const [k, c] = process.argv.slice(1).map((s) => { try { return JSON.parse(s.slice(0, s.lastIndexOf("\n"))).data } catch {} });
        const left = [k?.limit_remaining, c ? c.total_credits - c.total_usage : null].filter((n) => typeof n === "number"); if (left.length) console.log(Math.min(...left).toFixed(2)) } catch {}' "$answer" "$(openrouter credits)")
      if [[ $left ]]; then
        if (( ${left%.*} < 5 )); then warn "Only \$$left credit left. An image costs about \$0.07: openrouter.ai/credits"; else good "\$$left credit left (an image costs about \$0.07)"; fi
      fi
      break
    elif [[ $status == 401 || $status == 403 ]]; then
      warn "OpenRouter refuses this key."
      ask_key
    else
      warn "Could not reach OpenRouter to check the key. Is there internet?"
      yes "Start anyway?" || exit 1
      break
    fi
  done
  [[ $(setting OPENROUTER_API_KEY) && $status != 401 && $status != 403 ]] || stop "No working OpenRouter key. Try again, or practise with ./run.sh mock"
fi

# ---------- network ----------
port=${PORT:-$(setting PORT)}; port=${port:-3000}; export PORT=$port
if (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null; then
  stop "Port $port is already in use. Is the game still running in another window? Stop it there with Ctrl+C."
fi
good "Port $port is free"
if ! command -v ip >/dev/null; then :
elif [[ $(ip -4 -o addr show scope global up 2>/dev/null) ]]; then good "Connected to a network"; else warn "No network found. Connect the laptop to the same Wi-Fi as the phones."; fi

mkdir -p data
opened=data/.firewall-$port
allow=
if grep -qs '^ENABLED=yes' /etc/ufw/ufw.conf; then allow="ufw allow $port/tcp"
elif systemctl is-active -q firewalld 2>/dev/null; then allow="firewall-cmd --add-port=$port/tcp"; fi
if [[ $mac ]]; then good "If your Mac asks whether bun may accept incoming connections: choose Allow"
elif [[ ! $allow ]]; then good "No firewall in the way"
elif [[ -f $opened && $allow == ufw* ]]; then good "Firewall lets the phones in"
else
  warn "The firewall blocks the phones. This opens port $port: sudo $allow"
  if yes "Do that now? It asks for your password."; then
    # shellcheck disable=SC2086
    if sudo $allow; then touch "$opened"; good "Firewall lets the phones in"; else warn "That failed, so phones may not be able to join."; fi
  else warn "Then phones probably cannot join."; fi
fi

# ---------- which game ----------
unset NEW_GAME
if [[ $(find data/games -mindepth 2 -maxdepth 2 -name game.json -mmin -720 2>/dev/null | head -1) ]]; then
  echo
  echo "   There is a game from the last 12 hours."
  read -rp "   Press Enter to continue it, or type n for a new game: " a
  [[ $a =~ ^[nN] ]] && export NEW_GAME=1
fi

# ---------- go ----------
awake=()
[[ $mac ]] && awake=(caffeinate -dis)
[[ ! $mac ]] && for what in idle:sleep:handle-lid-switch idle:sleep; do
  if systemd-inhibit --what=$what --who=Bananen --why="Party game" true 2>/dev/null; then
    awake=(systemd-inhibit --what=$what --who=Bananen --why="Party game"); break
  fi
done
if [[ ${awake[*]} ]]; then good "The laptop stays awake while the game runs"; else warn "Turn off automatic sleep yourself in the power settings."; fi
[[ $(cat /sys/class/power_supply/A*/online 2>/dev/null | head -1) == 0 ]] && warn "The laptop is on battery. Plug it in."

url="http://localhost:$port"
(
  for _ in {1..60}; do curl -s -o /dev/null "$url/speel" && break; sleep 0.5; done
  for b in chromium google-chrome-stable google-chrome brave; do
    command -v "$b" >/dev/null && { "$b" "$url" >/dev/null 2>&1 & exit; }
  done
  if [[ $mac ]]; then open "$url"; else xdg-open "$url" >/dev/null 2>&1; fi
) &
echo; echo "   Stop the game with Ctrl+C. Everything is saved."

[[ $mock ]] && export MOCK_IMAGES=1
trap 'echo; echo "Stopped. Run ./run.sh again to continue."; exit 0' INT TERM
quick=0
while true; do
  began=$SECONDS
  "${awake[@]}" bun server/index.ts
  (( SECONDS - began < 10 )) && (( ++quick >= 3 )) && stop "The game keeps stopping. The reason is in the lines above."
  unset NEW_GAME # after a crash the same game goes on
  warn "The game stopped by itself. Starting again…"
  sleep 1
done
