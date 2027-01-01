# Bananen tegen de Mensheid

A party game for a laptop and everyone's phones. One player is the judge and shares a photo, the others let AI turn it into something silly, and the judge picks the winner. The name is Dutch for "Bananas Against Humanity", and the game itself is in Dutch too: the screens and the announcer.

## What you need

- A laptop with Linux, macOS or Windows, preferably connected to a TV
- A phone for every player, on the same Wi-Fi as the laptop
- An [OpenRouter](https://openrouter.ai) account with some credit for the AI images: about $0.07 per image. Six players and one round is 30 images, so about $2.

## 1. Get an OpenRouter key

You can skip this to practise first, with free fake images.

1. Create an account on [openrouter.ai](https://openrouter.ai).
2. Add credit on [openrouter.ai/credits](https://openrouter.ai/credits). $10 is plenty for an evening.
3. Go to [openrouter.ai/keys](https://openrouter.ai/keys) and create a key. Set a credit limit, so it can never spend more than you want.
4. Copy the key. It starts with `sk-or-` and is shown only once.

The game asks for the key the first time and keeps it in the file `.env` on your laptop. Never share it: whoever has the key can spend your credit.

## 2. Download the game

Download `bananen-tegen-de-mensheid.zip` from the [newest release](https://github.com/RianGoossens/bananas-against-humanity/releases/latest) and unpack it. On Windows: right-click the file and choose **Extract All**.

## 3. Start

The game runs on [Bun](https://bun.sh). The start script offers to install it, so you do not have to do that yourself.

### Linux

Open a terminal in the unpacked folder:

```
bash run.sh
```

It can also open the firewall for the phones. That asks for your password.

### Mac

Open **Terminal**, type `cd ` with a space after it, drag the unpacked folder into the window and press Enter. Then:

```
bash run.sh
```

If your Mac asks whether `bun` may accept incoming connections, choose **Allow**.

### Windows

Double-click `run.cmd` in the unpacked folder. If Windows warns about an unknown app, choose **More info** and then **Run anyway**. If the firewall asks, choose **Allow**, otherwise the phones cannot join.

### Installing Bun yourself

Only needed if the script could not do it.

- Linux and Mac: `curl -fsSL https://bun.sh/install | bash`
- Windows, in PowerShell: `powershell -c "irm bun.sh/install.ps1 | iex"`

Open a new terminal afterwards. `bun --version` should show a number.

## 4. Play

The big screen opens in your browser. Players scan the QR code with their phone. After the start nobody needs the laptop any more.

The first player to join is the game leader: the 👑 button on their phone starts the game, moves it on, silences players and more. Click another player's 👑 on the laptop to choose someone else.

- **Fullscreen:** press F11, or Ctrl+Cmd+F on a Mac. The game also tries this by itself when you press Start.
- **Practise for free:** `bash run.sh mock`, or on Windows type `cmd` in the address bar of the folder, press Enter and run `run.cmd mock`.
- **Stop:** Ctrl+C in the terminal. Next time it asks whether to continue the last game.
- **Update:** download the new version and copy `data` and `.env` from the old folder. `.env` can be hidden: press Ctrl+H on Linux or Cmd+Shift+. on a Mac.
- **Another announcer:** change `VOICE` in `.env`.

## Phones cannot connect?

- Check that the phone is on the same Wi-Fi as the laptop, and not on mobile data.
- Try the other address in the lobby, if there is one.
- Allow Bun, or port 3000, through the laptop's firewall. On Windows, set the Wi-Fi network to **Private**.
- Guest Wi-Fi often blocks devices from reaching each other. Use a phone hotspot for the laptop and the phones instead.

## Privacy

Photos, prompts and results are stored on your laptop only, in `data`. The photos to edit, the prompts, the players' names and the chat messages go to OpenRouter to make the images and voices.

## Development

The audio is in [Git LFS](https://git-lfs.com): install `git-lfs` and run `git lfs install` once before cloning. To publish a release, describe the version in `CHANGELOG.md` first; that text goes on the release page. Then open [Actions → Release](https://github.com/RianGoossens/bananas-against-humanity/actions/workflows/release.yml), press **Run workflow** and fill in a version like `v1.0.0`. Pushing a `v*` tag does the same.
