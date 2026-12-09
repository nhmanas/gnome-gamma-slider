# Gamma Slider

A GNOME Shell extension that adds a **display gamma slider** to Quick Settings, right below the brightness slider.

- Range 0.5 – 2.0, with 1.0 (unchanged) in the middle. Higher values brighten mid-tones, lower values darken them.
- While dragging, the slider sticks to steps of 0.25 (0.75, 1.0, 1.25 …) when it gets within ±0.05 of one. Values in between are still reachable, and keyboard and scroll adjust it in fine steps.
- Click the slider icon, or open the menu with the arrow and choose **Reset to Default**, to go back to 1.0.
- The value is remembered across sessions and stays applied on the lock screen.

## How it works

Gamma is applied as a small GLSL shader (`pow(color, 1/gamma)`) on GNOME Shell's whole UI. It does not touch the hardware gamma table, so it works on any GPU and does not fight with Night Light.

The shader is only active while gamma differs from 1.0, so at the default value there is no rendering cost.

**Limitations**

- The shader applies to every connected monitor, not only the built-in one.
- Screenshots and screen recordings include the gamma change.
- The mouse cursor is drawn on a separate hardware plane and is not affected.

## Requirements

GNOME Shell 51.

## Install

### From source

```sh
git clone https://github.com/nhmanas/gnome-gamma-slider.git
cd gnome-gamma-slider
make install
```

Then log out and back in (required on Wayland for a newly installed extension), and run:

```sh
make enable
```

### From a release zip

```sh
gnome-extensions install --force gamma-slider@nhmanas.github.io.shell-extension.zip
```

Log out and back in, then enable it in the Extensions app or with `gnome-extensions enable gamma-slider@nhmanas.github.io`.

## Development

| Command          | What it does                                               |
| ---------------- | ---------------------------------------------------------- |
| `make pack`      | Builds `dist/gamma-slider@nhmanas.github.io.shell-extension.zip` |
| `make install`   | Builds and installs the zip for the current user           |
| `make enable` / `make disable` | Turns the extension on or off                |
| `make uninstall` | Disables and removes the extension                         |
| `make log`       | Follows GNOME Shell's log, filtered for this extension     |

Source files are in [`src/`](src/).

## License

[GPL-2.0-or-later](LICENSE)
