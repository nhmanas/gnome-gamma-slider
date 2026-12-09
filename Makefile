UUID     := gamma-slider@nhmanas.github.io
SRC      := src
DIST     := dist
ZIP      := $(DIST)/$(UUID).shell-extension.zip
SOURCES  := $(SRC)/metadata.json $(SRC)/extension.js \
            $(wildcard $(SRC)/schemas/*.gschema.xml)

.PHONY: all pack install uninstall enable disable log clean

all: pack

# Builds the zip accepted by extensions.gnome.org and `gnome-extensions install`.
# gnome-extensions pack also compiles the GSettings schema.
pack: $(ZIP)

$(ZIP): $(SOURCES)
	@mkdir -p $(DIST)
	gnome-extensions pack --force --out-dir=$(DIST) \
		--extra-source=../LICENSE $(SRC)

# On Wayland, a newly installed extension is picked up after logging out and in.
install: pack
	gnome-extensions install --force $(ZIP)
	@echo "Installed. Log out and back in, then run: make enable"

enable:
	gnome-extensions enable $(UUID)

disable:
	-gnome-extensions disable $(UUID)

uninstall: disable
	gnome-extensions uninstall $(UUID)

# Follow GNOME Shell's log for messages from this extension.
log:
	journalctl --user -f -o cat /usr/bin/gnome-shell | grep --line-buffered -i gamma

clean:
	rm -rf $(DIST)
